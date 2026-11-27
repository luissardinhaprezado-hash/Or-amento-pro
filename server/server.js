const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT || 8787);
const DATA = process.env.ORCAMENTO_DATA_DIR || path.join(__dirname, 'data');
const DB = path.join(DATA, 'db.json');
const PUBLIC = path.join(__dirname, 'public');
fs.mkdirSync(DATA, { recursive: true });
if (!fs.existsSync(DB)) fs.writeFileSync(DB, JSON.stringify({quotes:[], clients:[], settings:{companyName:'', nif:'', phone:'', email:'', address:''}}, null, 2));

function load(){ try{return JSON.parse(fs.readFileSync(DB,'utf8'));}catch{return {quotes:[],clients:[],settings:{}};} }
function save(db){ fs.writeFileSync(DB, JSON.stringify(db,null,2)); }
function send(res, code, body, type='application/json; charset=utf-8'){
  res.writeHead(code, {'Content-Type':type,'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type','Access-Control-Allow-Methods':'GET,POST,PUT,DELETE,OPTIONS'});
  res.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
}
function body(req){return new Promise((resolve,reject)=>{let s='';req.on('data',d=>{s+=d;if(s.length>2e6) reject(new Error('Pedido demasiado grande'));});req.on('end',()=>{try{resolve(s?JSON.parse(s):{});}catch{reject(new Error('JSON inválido'));}});});}
function eur(n){return new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR'}).format(Number(n)||0);}

function calcQuote(input, marketResults=[]) {
  const d = String(input.description || '').toLowerCase();
  const area = Number(input.wallArea || input.areas?.paredes || 0) ||
    Number((d.match(/(\d+(?:[,.]\d+)?)\s*m(?:2|²)/i)||[])[1]?.replace(',','.')) || 0;
  let lines = Array.isArray(input.lines) ? input.lines.slice() : [];
  const warnings = [];

  function add(description, unit, qty, price, kind) {
    lines.push({
      description, unit, qty, unitPrice:price,
      kind:kind || 'material',
      source:'Estimativa indicativa — preço não confirmado'
    });
  }

  if (!lines.length) {
    if (/pint|pared|fachada/i.test(d)) {
      if (area > 0) {
        add('Proteção de pavimentos e vãos','m²',area,0.85);
        add('Preparação e reparação de paredes','m²',area,5.5,'labor');
        add('Primário / selante','m²',area,1.35);
        add('Pintura — duas demãos','m²',area,3.9,'labor');
        add('Tintas e consumíveis','m²',area,2.4);
        add('Limpeza final','serviço',1,65,'labor');
      } else warnings.push('Indica a área das paredes para calcular a pintura.');
    }
    if (/telhad|telha/i.test(d)) {
      if (area > 0) {
        add('Lavagem de telhado','m²',area,6.5,'labor');
        add('Tratamento de musgos e algas','m²',area,3.5);
        add('Proteção e limpeza final','serviço',1,45,'labor');
      } else warnings.push('Indica a área do telhado.');
    }
    if (/pavimento|cerâmica|ceramica|azulejo|porcelânico|porcelanico/i.test(d)) {
      if (area > 0) {
        add('Revestimento — referência','m²',area,20);
        add('Colas e materiais de assentamento','m²',area,8);
        add('Assentamento de revestimento','m²',area,25,'labor');
        add('Juntas e acabamentos','m²',area,5,'labor');
      } else warnings.push('Indica a área do pavimento.');
    }
    if (/pladur|gesso cartonado|teto falso|tecto falso/i.test(d)) {
      if (area > 0) {
        add('Placas e estrutura de pladur','m²',area,25);
        add('Massas, fitas e acessórios','m²',area,5);
        add('Montagem de pladur','m²',area,15,'labor');
        add('Tratamento de juntas','m²',area,8,'labor');
      } else warnings.push('Indica a área de pladur.');
    }
    if (/canaliza|tubagem|esgoto/i.test(d)) {
      const n = Number((d.match(/(\d+)\s*(?:pontos?|torneiras?|sanitas?)/i)||[])[1] || 0);
      if (n) {
        add('Materiais de canalização','ponto',n,35);
        add('Mão de obra de canalização','ponto',n,65,'labor');
      } else warnings.push('Indica o número de pontos de canalização.');
    }
    if (/eletricidade|elétric|electricidade|tomadas|interruptores/i.test(d)) {
      const n = Number((d.match(/(\d+)\s*(?:pontos?|tomadas?|interruptores?)/i)||[])[1] || 0);
      if (n) {
        add('Materiais elétricos','ponto',n,18);
        add('Mão de obra elétrica','ponto',n,35,'labor');
      } else warnings.push('Indica o número de tomadas ou pontos elétricos.');
    }
    if (!lines.length && !warnings.length)
      warnings.push('Trabalho não reconhecido automaticamente. Necessita de levantamento técnico.');
  }

  const normalized = lines.map((l,i)=>({
    id:l.id || 'L'+(i+1),
    description:String(l.description || 'Trabalho').trim(),
    unit:String(l.unit || 'un.'),
    qty:Math.max(0,Number(l.qty)||0),
    unitPrice:Math.max(0,Number(l.unitPrice)||0),
    kind:l.kind==='labor'?'Mão de obra':'Material/serviço',
    source:l.source || 'Preço por confirmar'
  }));

  const subtotal=normalized.reduce((v,l)=>v+l.qty*l.unitPrice,0);
  const travel=Math.max(0,Number(input.travel)||0);
  const indirectPct=Math.max(0,Number(input.indirectPct ?? 5));
  const contingencyPct=Math.max(0,Number(input.contingencyPct ?? 5));
  const marginPct=Math.max(0,Number(input.marginPct ?? 20));
  const base=subtotal+travel;
  const indirect=base*indirectPct/100;
  const contingency=base*contingencyPct/100;
  const costBase=base+indirect+contingency;
  const profit=costBase*marginPct/100;
  const net=costBase+profit;
  const vatPct=Math.max(0,Number(input.vatPct ?? 23));
  const vat=net*vatPct/100;

  return {
    lines:normalized,warnings,subtotal,travel,indirectPct,indirect,
    contingencyPct,contingency,marginPct,profit,net,vatPct,vat,
    total:net+vat,currency:'EUR'
  };
}

function pdfEscape(s){return String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^\x20-\x7E]/g,'?').replace(/([\\()])/g,'\\$1');}
function makePdf(q){
  const c=q.calculation;
  const rows=[];
  const clean=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^\x20-\x7E]/g,'?');
  const add=input=>{ let s=input;
    let value=clean(s);
    while(value.length>88){
      let cut=value.lastIndexOf(' ',88);
      if(cut<30)cut=88;
      rows.push(value.slice(0,cut));
      s=value.slice(cut).trim();
      value=clean(s);
    }
    rows.push(value);
  };

  add('ORCAMENTO PRO - ORCAMENTO DE CONSTRUCAO CIVIL');
  add('Referencia: '+q.reference+'     Data: '+new Date(q.createdAt).toLocaleDateString('pt-PT'));
  add('Cliente: '+(q.clientName||'A preencher'));
  add('Local: '+(q.concelho||'')+', '+(q.district||''));
  add('');
  add('DESCRICAO DOS TRABALHOS');
  add(q.description||'Nao indicada');
  add('');
  add('MAPA DE QUANTIDADES E PRECOS');
  add('Descricao | Quantidade | Unidade | Preco unitario | Total');
  for(const l of c.lines){
    add(l.description+' | '+l.qty+' | '+l.unit+' | '+eur(l.unitPrice)+' | '+eur(l.qty*l.unitPrice));
    add('   Origem: '+(l.source||'Preco por confirmar'));
  }
  add('');
  add('RESUMO FINANCEIRO');
  add('Subtotal: '+eur(c.subtotal));
  add('Deslocacao: '+eur(c.travel));
  add('Custos indiretos ('+c.indirectPct+'%): '+eur(c.indirect));
  add('Imprevistos ('+c.contingencyPct+'%): '+eur(c.contingency));
  add('Margem comercial ('+c.marginPct+'%): '+eur(c.profit));
  add('Total sem IVA: '+eur(c.net));
  add('IVA ('+c.vatPct+'%): '+eur(c.vat));
  add('TOTAL COM IVA: '+eur(c.total));
  add('');
  add('PESQUISA DE MERCADO');
  const research=q.research||{};
  add('Fornecedor da consulta: '+(research.provider||'Consulta nao identificada'));
  add('Data da consulta: '+(research.searchedAt?new Date(research.searchedAt).toLocaleString('pt-PT'):'Nao indicada'));
  add(research.message||'Resultados informativos; confirmar precos e disponibilidade.');
  add('');
  for(const r of research.results||[]){
    add('Material: '+(r.material||'Nao identificado'));
    add('Fornecedor: '+(r.supplier||'Nao identificado'));
    add('Produto: '+(r.title||'Nao identificado'));
    add('Preco: '+(r.priceConfirmed===true&&Number(r.price)>0?eur(r.price):'NAO CONFIRMADO'));
    if(r.unit)add('Embalagem/unidade: '+r.unit);
    add('Estado: '+(r.priceConfirmed===true?'Preco encontrado na pagina do fornecedor':'Preco por confirmar'));
    if(r.checkedAt)add('Verificado em: '+new Date(r.checkedAt).toLocaleString('pt-PT'));
    if(r.url)add('Ligacao: '+r.url);
    add('');
  }
  add('NOTA: Os precos de mercado sao referencias de consulta e nao alteram automaticamente os precos aplicados no calculo.');
  add('Valores estimados devem ser confirmados junto do fornecedor antes da adjudicacao.');
  add('');
  add('PRAZO E CONDICOES');
  add('Prazo: '+(q.duration||'A confirmar apos visita e validacao'));
  add('Pagamento: '+(q.paymentTerms||'A acordar por escrito'));
  add('Validade: '+(q.validity||'15 dias'));
  add('');
  add('PRESSUPOSTOS, EXCLUSOES E ACEITACAO');
  add(q.assumptions||'Quantidades e condicoes dependem de confirmacao no local. Trabalhos ocultos, patologias nao visiveis, alteracoes ao ambito e trabalhos adicionais carecem de avaliacao e aprovacao escrita.');
  add('');
  add('Proposta estimativa sujeita a verificacao das medidas, estado dos suportes, acessos e enquadramento fiscal.');
  add('');
  add('O Prestador: __________________________');
  add('O Cliente: ____________________________');
  add('Data: ____ / ____ / ______');

  const pages=[];
  for(let i=0;i<rows.length;i+=55)pages.push(rows.slice(i,i+55));
  const objects=[];
  objects[1]='<< /Type /Catalog /Pages 2 0 R >>';
  objects[3]='<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  const pageIds=pages.map((_,i)=>4+i*2);
  objects[2]='<< /Type /Pages /Kids ['+pageIds.map(id=>id+' 0 R').join(' ')+'] /Count '+pages.length+' >>';

  pages.forEach((page,i)=>{
    const pageId=4+i*2;
    const contentId=pageId+1;
    const commands=['BT','/F1 9 Tf','45 800 Td','13 TL'];
    page.forEach((line,j)=>{
      if(j)commands.push('T*');
      const escaped=line.replace(/\\/g,'\\\\').replace(/\(/g,'\\(').replace(/\)/g,'\\)');
      commands.push('('+escaped+') Tj');
    });
    commands.push('ET');
    const content=commands.join('\n');
    objects[pageId]='<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents '+contentId+' 0 R >>';
    objects[contentId]='<< /Length '+Buffer.byteLength(content,'ascii')+' >>\nstream\n'+content+'\nendstream';
  });

  let pdf='%PDF-1.4\n';
  const offsets=[0];
  for(let i=1;i<objects.length;i++){
    offsets[i]=Buffer.byteLength(pdf,'ascii');
    pdf+=i+' 0 obj\n'+objects[i]+'\nendobj\n';
  }
  const xref=Buffer.byteLength(pdf,'ascii');
  pdf+='xref\n0 '+objects.length+'\n0000000000 65535 f \n';
  for(let i=1;i<objects.length;i++)pdf+=String(offsets[i]).padStart(10,'0')+' 00000 n \n';
  pdf+='trailer\n<< /Size '+objects.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF';
  return Buffer.from(pdf,'ascii');
}

async function searchWeb(input) {
  const calculation = calcQuote(input);
  const materials = calculation.lines
    .filter(line => line.kind !== 'Mão de obra' && line.qty > 0)
    .slice(0, 6);

  const searchedAt = new Date().toISOString();

  function queryFor(description) {
    const d = description.toLowerCase();
    if (/tinta|consumíveis/.test(d))
      return 'tinta branca interior mate 15 litros';
    if (/primário|selante/.test(d))
      return 'primário selante paredes interior';
    if (/proteção/.test(d))
      return 'plástico proteção pintura fita pintor';
    if (/musgos|algas/.test(d))
      return 'removedor musgo algas telhado';
    if (/revestimento/.test(d))
      return 'pavimento cerâmico';
    if (/colas|assentamento/.test(d))
      return 'cimento cola flexível 25 kg';
    if (/juntas/.test(d))
      return 'massa juntas cerâmica';
    if (/placas|estrutura/.test(d))
      return 'placa gesso cartonado 13 mm';
    if (/massas|fitas/.test(d))
      return 'massa juntas pladur fita';
    if (/canalização/.test(d))
      return 'tubo multicamada canalização';
    if (/elétricos/.test(d))
      return 'tomadas cabos material elétrico';
    return description;
  }

  async function getPaintPrice() {
    const url = 'https://www.maxmat.pt/pt/tintas-2000/tinta-obra-facil-interior-mate-branco-15l_p13837.html';

    try {
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Linux; Android 10) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36',
          'Accept-Language': 'pt-PT,pt;q=0.9'
        },
        signal: AbortSignal.timeout(10000)
      });

      if (!response.ok) throw Error('HTTP ' + response.status);

      const html = await response.text();
      const scripts = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
      const products = [];

      function collect(value) {
        if (!value || typeof value !== 'object') return;
        if (Array.isArray(value)) return value.forEach(collect);
        const type = value['@type'];
        if (type === 'Product' || (Array.isArray(type) && type.includes('Product'))) products.push(value);
        for (const child of Object.values(value)) {
          if (child && typeof child === 'object') collect(child);
        }
      }

      for (const match of scripts) {
        try { collect(JSON.parse(match[1])); } catch {}
      }

      const product = products.find(p => {
        const name = String(p.name || '').toLowerCase()
          .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        return name.includes('tinta') &&
          name.includes('interior') &&
          name.includes('branco') &&
          /15\s?l\b/.test(name);
      });

      if (!product) throw Error('A página não forneceu dados estruturados de um produto compatível de 15 litros.');

      const offers = Array.isArray(product.offers) ? product.offers : [product.offers];
      const offer = offers.find(o => o && o.price != null &&
        (!o.priceCurrency || o.priceCurrency === 'EUR'));

      if (!offer) throw Error('Não foi encontrado preço EUR associado ao produto.');

      const price = Number(String(offer.price).replace(',', '.'));
      if (!Number.isFinite(price) || price <= 0) throw Error('Preço inválido.');

      return {
        title: product.name,
        url,
        supplier: 'MaxMat',
        price,
        currency: 'EUR',
        unit: 'balde de 15 litros',
        priceConfirmed: true,
        source: 'Dados estruturados do produto no fornecedor',
        checkedAt: searchedAt
      };
    } catch (error) {
      return {
        title: 'Tinta branca interior mate 15L — consultar fornecedor',
        url,
        supplier: 'MaxMat',
        price: null,
        priceConfirmed: false,
        source: 'Preço não validado nos dados do produto',
        error: error.message,
        checkedAt: searchedAt
      };
    }
  }

  async function searchMaterial(line) {
    const phrase = queryFor(line.description);
    const results = [];

    if (/tinta|consumíveis/.test(line.description.toLowerCase())) {
      const item = await getPaintPrice();
      results.push({
        material: line.description,
        lineId: line.id,
        query: phrase,
        ...item
      });

      results.push({
        material: line.description,
        lineId: line.id,
        title: 'Consultar tintas brancas de interior 15 litros',
        url: 'https://www.leroymerlin.pt/produtos/tintas-e-drogaria/tintas-para-paredes-interiores-e-tetos/tintas-brancas/tinta-branca-de-interior-15l-p.html',
        supplier: 'Leroy Merlin',
        price: null,
        priceConfirmed: false,
        source: 'Catálogo do fornecedor — confirmar preço e disponibilidade',
        checkedAt: searchedAt
      });
    } else {
      const stores = [
        { name: 'Leroy Merlin', domain: 'leroymerlin.pt' },
        { name: 'MaxMat', domain: 'maxmat.pt' },
        { name: 'OBRAMAT', domain: 'obramat.pt' }
      ];

      for (const store of stores) {
        const url = 'https://www.google.com/search?q=' +
          encodeURIComponent('site:' + store.domain + ' ' + phrase);

        results.push({
          material: line.description,
          lineId: line.id,
          query: phrase,
          title: 'Pesquisar ' + phrase + ' — ' + store.name,
          url,
          supplier: store.name,
          price: null,
          priceConfirmed: false,
          source: 'Pesquisa direcionada ao fornecedor — preço por confirmar',
          checkedAt: searchedAt
        });
      }
    }

    return {
      material: line.description,
      query: phrase,
      results,
      error: null
    };
  }

  const targets = materials.length ? materials : [{
    id: 'GERAL',
    description: String(input.description || 'Materiais de construção'),
    qty: 1,
    kind: 'Material/serviço'
  }];

  const searches = await Promise.all(targets.map(searchMaterial));
  const results = searches.flatMap(item => item.results).slice(0, 18);

  const searchedMaterials = searches.map(item => ({
    material: item.material,
    query: item.query,
    results: item.results.length,
    error: item.error
  }));

  const confirmed = results.filter(item => item.priceConfirmed).length;

  return {
    configured: true,
    provider: 'Consulta direta a fornecedores e pesquisas direcionadas',
    searchedAt,
    searchedMaterials,
    results,
    priceConfirmed: confirmed > 0,
    message: confirmed
      ? confirmed + ' preço(s) lido(s) diretamente em página(s) de fornecedor. Confirme embalagem e disponibilidade.'
      : 'Foram criadas consultas por fornecedor, mas nenhum preço foi confirmado. Mantêm-se as estimativas indicativas.'
  };
}

const server=http.createServer(async(req,res)=>{
  if(req.method==='OPTIONS') return send(res,204,{});
  const url=new URL(req.url,'http://127.0.0.1');
  try{
    if(url.pathname==='/api/health') return send(res,200,{ok:true,name:'ORÇAMENTO PRO',version:'1.0.0'});
    if(url.pathname==='/api/settings' && req.method==='GET') return send(res,200,load().settings);
    if(url.pathname==='/api/settings' && req.method==='PUT'){const b=await body(req);const db=load();db.settings={...db.settings,...b};save(db);return send(res,200,db.settings);}
    if(url.pathname==='/api/quotes' && req.method==='GET') return send(res,200,load().quotes.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)));
    if(url.pathname==='/api/quotes' && req.method==='POST'){
      const b=await body(req); if(!b.description?.trim()) return send(res,400,{error:'Descreva os trabalhos a executar.'});
      const research=await searchWeb(b);
      const calc=calcQuote(b,research.results);
      const db=load(); const q={...b,id:crypto.randomUUID(),reference:`OP-${new Date().toISOString().slice(0,10).replace(/-/g,'')}-${String(db.quotes.length+1).padStart(3,'0')}`,createdAt:new Date().toISOString(),research,calculation:calc};
      db.quotes.push(q);save(db);return send(res,201,q);
    }
    const pdfMatch=url.pathname.match(/^\/api\/quotes\/([a-f0-9-]+)\/pdf$/i);
    if(pdfMatch && req.method==='GET'){
      const q=load().quotes.find(x=>x.id===pdfMatch[1]);if(!q)return send(res,404,{error:'Orçamento não encontrado.'});
      const pdf=makePdf(q);res.writeHead(200,{'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="${q.reference}.pdf"`,'Content-Length':pdf.length});return res.end(pdf);
    }
    
    const duplicateMatch=url.pathname.match(/^\/api\/quotes\/([a-f0-9-]+)\/duplicate$/i);
    if(duplicateMatch && req.method==='POST'){
      const db=load();
      const original=db.quotes.find(x=>x.id===duplicateMatch[1]);
      if(!original) return send(res,404,{error:'Orçamento não encontrado.'});
      const input={...original};
      delete input.id;
      delete input.reference;
      delete input.createdAt;
      delete input.updatedAt;
      delete input.research;
      delete input.calculation;
      const research=await searchWeb(input);
      const calculation=calcQuote(input,research.results);
      const date=new Date().toISOString().slice(0,10).replace(/-/g,'');
      let sequence=db.quotes.length+1;
      let reference;
      do {
        reference=`OP-${date}-${String(sequence++).padStart(3,'0')}`;
      } while(db.quotes.some(x=>x.reference===reference));
      const copy={
        ...input,
        id:crypto.randomUUID(),
        reference,
        createdAt:new Date().toISOString(),
        research,
        calculation
      };
      db.quotes.push(copy);
      save(db);
      return send(res,201,copy);
    }

    const quoteMatch=url.pathname.match(/^\/api\/quotes\/([a-f0-9-]+)$/i);
    if(quoteMatch && req.method==='GET'){const q=load().quotes.find(x=>x.id===quoteMatch[1]);return q?send(res,200,q):send(res,404,{error:'Não encontrado'});}
    
    if(quoteMatch && req.method==='PUT'){
      const b=await body(req);
      if(!String(b.description||'').trim())
        return send(res,400,{error:'Descreva os trabalhos a executar.'});
      const db=load();
      const i=db.quotes.findIndex(x=>x.id===quoteMatch[1]);
      if(i<0) return send(res,404,{error:'Orçamento não encontrado.'});
      const old=db.quotes[i];
      const research=await searchWeb(b);
      const calculation=calcQuote(b,research.results);
      const updated={
        ...old,
        ...b,
        id:old.id,
        reference:old.reference,
        createdAt:old.createdAt,
        updatedAt:new Date().toISOString(),
        research,
        calculation
      };
      db.quotes[i]=updated;
      save(db);
      return send(res,200,updated);
    }

    if(quoteMatch && req.method==='DELETE'){const db=load();db.quotes=db.quotes.filter(x=>x.id!==quoteMatch[1]);save(db);return send(res,200,{ok:true});}
    if(url.pathname==='/api/research' && req.method==='POST'){const b=await body(req);return send(res,200,await searchWeb(b));}

    // Gestão de clientes
    if(url.pathname==='/api/clients' && req.method==='GET'){
      const db=load();
      db.clients=Array.isArray(db.clients)?db.clients:[];
      return send(res,200,db.clients.sort((a,b)=>a.name.localeCompare(b.name,'pt-PT')));
    }

    if(url.pathname==='/api/clients' && req.method==='POST'){
      const b=await body(req);
      if(!String(b.name||'').trim()) return send(res,400,{error:'O nome do cliente é obrigatório.'});
      const db=load();
      db.clients=Array.isArray(db.clients)?db.clients:[];
      const client={
        id:crypto.randomUUID(),
        name:String(b.name).trim(),
        company:String(b.company||'').trim(),
        nif:String(b.nif||'').trim(),
        phone:String(b.phone||'').trim(),
        email:String(b.email||'').trim(),
        address:String(b.address||'').trim(),
        postalCode:String(b.postalCode||'').trim(),
        notes:String(b.notes||'').trim(),
        createdAt:new Date().toISOString(),
        updatedAt:new Date().toISOString()
      };
      db.clients.push(client);
      save(db);
      return send(res,201,client);
    }

    const clientMatch=url.pathname.match(/^\/api\/clients\/([a-f0-9-]+)$/i);
    if(clientMatch && req.method==='GET'){
      const client=load().clients?.find(x=>x.id===clientMatch[1]);
      return client?send(res,200,client):send(res,404,{error:'Cliente não encontrado.'});
    }
    if(clientMatch && req.method==='PUT'){
      const b=await body(req);
      const db=load();
      db.clients=Array.isArray(db.clients)?db.clients:[];
      const i=db.clients.findIndex(x=>x.id===clientMatch[1]);
      if(i<0) return send(res,404,{error:'Cliente não encontrado.'});
      const fields=['name','company','nif','phone','email','address','postalCode','notes'];
      const updated={...db.clients[i]};
      for(const k of fields) if(b[k]!==undefined) updated[k]=String(b[k]??'').trim();
      if(!updated.name) return send(res,400,{error:'O nome do cliente é obrigatório.'});
      updated.updatedAt=new Date().toISOString();
      db.clients[i]=updated;
      save(db);
      return send(res,200,updated);
    }
    if(clientMatch && req.method==='DELETE'){
      const db=load();
      db.clients=Array.isArray(db.clients)?db.clients:[];
      const before=db.clients.length;
      db.clients=db.clients.filter(x=>x.id!==clientMatch[1]);
      if(db.clients.length===before) return send(res,404,{error:'Cliente não encontrado.'});
      save(db);
      return send(res,200,{ok:true});
    }

    // Catálogo de materiais e serviços
    if(url.pathname==='/api/catalog' && req.method==='GET'){
      const db=load();
      db.catalog=Array.isArray(db.catalog)?db.catalog:[];
      return send(res,200,db.catalog.sort((a,b)=>a.name.localeCompare(b.name,'pt-PT')));
    }

    if(url.pathname==='/api/catalog' && req.method==='POST'){
      const b=await body(req);
      if(!String(b.name||'').trim()) return send(res,400,{error:'O nome do artigo é obrigatório.'});
      const price=Number(b.unitPrice);
      if(!Number.isFinite(price)||price<0) return send(res,400,{error:'Indica um preço unitário válido.'});
      const db=load();
      db.catalog=Array.isArray(db.catalog)?db.catalog:[];
      const item={
        id:crypto.randomUUID(),
        name:String(b.name).trim(),
        category:String(b.category||'Geral').trim(),
        unit:String(b.unit||'un.').trim(),
        unitPrice:price,
        kind:['material','labor','service'].includes(b.kind)?b.kind:'material',
        supplier:String(b.supplier||'').trim(),
        source:String(b.source||'Preço introduzido manualmente').trim(),
        createdAt:new Date().toISOString(),
        updatedAt:new Date().toISOString()
      };
      db.catalog.push(item);
      save(db);
      return send(res,201,item);
    }

    const catalogMatch=url.pathname.match(/^\/api\/catalog\/([a-f0-9-]+)$/i);
    if(catalogMatch && req.method==='GET'){
      const item=load().catalog?.find(x=>x.id===catalogMatch[1]);
      return item?send(res,200,item):send(res,404,{error:'Artigo não encontrado.'});
    }
    if(catalogMatch && req.method==='PUT'){
      const b=await body(req);
      const db=load();
      db.catalog=Array.isArray(db.catalog)?db.catalog:[];
      const i=db.catalog.findIndex(x=>x.id===catalogMatch[1]);
      if(i<0) return send(res,404,{error:'Artigo não encontrado.'});
      const updated={...db.catalog[i]};
      for(const k of ['name','category','unit','supplier','source']) {
        if(b[k]!==undefined) updated[k]=String(b[k]??'').trim();
      }
      if(b.unitPrice!==undefined) {
        const price=Number(b.unitPrice);
        if(!Number.isFinite(price)||price<0) return send(res,400,{error:'Indica um preço unitário válido.'});
        updated.unitPrice=price;
      }
      if(b.kind!==undefined) {
        if(!['material','labor','service'].includes(b.kind)) return send(res,400,{error:'Tipo de artigo inválido.'});
        updated.kind=b.kind;
      }
      if(!updated.name) return send(res,400,{error:'O nome do artigo é obrigatório.'});
      updated.updatedAt=new Date().toISOString();
      db.catalog[i]=updated;
      save(db);
      return send(res,200,updated);
    }
    if(catalogMatch && req.method==='DELETE'){
      const db=load();
      db.catalog=Array.isArray(db.catalog)?db.catalog:[];
      const before=db.catalog.length;
      db.catalog=db.catalog.filter(x=>x.id!==catalogMatch[1]);
      if(db.catalog.length===before) return send(res,404,{error:'Artigo não encontrado.'});
      save(db);
      return send(res,200,{ok:true});
    }

    // Static frontend
    let p=url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname);
    const full=path.resolve(PUBLIC,'.'+p);
    if(!full.startsWith(PUBLIC)) return send(res,403,{error:'Acesso negado'});
    if(fs.existsSync(full)&&fs.statSync(full).isFile()){
      const ext=path.extname(full);const type={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'}[ext]||'application/octet-stream';
      res.writeHead(200,{'Content-Type':type});return fs.createReadStream(full).pipe(res);
    }
    return send(res,404,{error:'Não encontrado'});
  }catch(e){return send(res,500,{error:e.message||'Erro interno'});}
});
server.listen(PORT,'0.0.0.0',()=>console.log(`ORÇAMENTO PRO ativo em http://127.0.0.1:${PORT}`));
