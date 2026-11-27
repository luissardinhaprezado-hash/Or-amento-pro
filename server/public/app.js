const $=s=>document.querySelector(s);
const districts=['Aveiro','Açores','Beja','Braga','Bragança','Castelo Branco','Coimbra','Évora','Faro','Guarda','Leiria','Lisboa','Madeira','Portalegre','Porto','Santarém','Setúbal','Viana do Castelo','Vila Real','Viseu'];
$('#district').innerHTML='<option value="">Selecionar distrito</option>'+districts.map(x=>`<option>${x}</option>`).join('');
function euro(n){return new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR'}).format(n||0)}
async function api(url,opts={}){const r=await fetch(url,{headers:{'Content-Type':'application/json'},...opts});const d=await r.json();if(!r.ok)throw Error(d.error||'Erro de comunicação');return d}
function tab(name){document.querySelectorAll('.panel').forEach(x=>x.classList.add('hidden'));$('#'+name).classList.remove('hidden');document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('active',x.dataset.tab===name));if(name==='history')loadHistory();if(name==='settings')loadSettings();if(name==='clients')loadClients();if(name==='catalog')loadCatalog()}
document.querySelectorAll('.tab').forEach(b=>b.onclick=()=>tab(b.dataset.tab));$('#newBtn').onclick=()=>{
  editingQuoteId=null;
  quoteLines=[];
  $('#quoteForm').reset();
  $('#generate').textContent='Pesquisar e gerar orçamento';
  $('#result').classList.add('hidden');
  renderQuoteLines();
  tab('create');
};
function renderQuote(q){
 const c=q.calculation,r=q.research||{};
 $('#result').classList.remove('hidden');
 $('#result').innerHTML=`<h2>Orçamento ${q.reference}</h2><p>${q.clientName||'Cliente por identificar'} · ${q.concelho}, ${q.district}</p><p class="total">${euro(c.total)}</p><p class="hint">Total com IVA (${c.vatPct}%). Sem IVA: ${euro(c.net)}.</p><div class="section-title">Discriminação</div>${c.lines.map(l=>`<div class="line"><span>${esc(l.description)}<small class="source">${l.qty} ${esc(l.unit)} × ${euro(l.unitPrice)}</small></span><b>${euro(l.qty*l.unitPrice)}</b></div>`).join('')}<div class="line"><span>Subtotal</span><b>${euro(c.subtotal)}</b></div><div class="line"><span>Deslocação</span><b>${euro(c.travel)}</b></div><div class="line"><span>Custos indiretos</span><b>${euro(c.indirect)}</b></div><div class="line"><span>Provisão de imprevistos</span><b>${euro(c.contingency)}</b></div><div class="line"><span>Margem comercial</span><b>${euro(c.profit)}</b></div><div class="line"><span>IVA</span><b>${euro(c.vat)}</b></div><div class="section-title">Pesquisa de mercado</div><p class="hint">${esc(r.message|| (r.configured?'Pesquisa realizada. Confirma as fontes e a aplicabilidade local.':'Pesquisa online não configurada. Valores introduzidos/estimados.'))}</p>${(r.results||[]).map(x=>{const ok=x.priceConfirmed===true&&Number(x.price)>0;const info=[x.supplier,x.unit,x.source,x.checkedAt?new Date(x.checkedAt).toLocaleString('pt-PT'):null].filter(Boolean).join(' · ');return `<div class="source"><a href="${escAttr(x.url||'#')}" target="_blank" rel="noopener">${esc(x.title||x.url||'Resultado')}</a><br><b>${ok?euro(x.price)+' '+esc(x.currency||'EUR'):'Preço não confirmado'}</b><br>${esc(info)}<br>${esc((x.content||'').slice(0,240))}</div>`}).join('')}<div class="actions"><button class="primary" id="pdfBtn">Descarregar / Partilhar PDF</button><button class="secondary" id="copyBtn">Copiar resumo</button></div><p class="hint">Revê as quantidades, fontes, preços, IVA e condições antes de enviar ao cliente.</p>`;
 $('#pdfBtn').onclick=()=>sharePdf(q);$('#copyBtn').onclick=()=>copySummary(q);
}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function escAttr(s){return esc(s).replace(/javascript:/gi,'')}
async function sharePdf(q){
 const res=await fetch(`/api/quotes/${q.id}/pdf`);if(!res.ok){alert('Não foi possível gerar o PDF.');return}
 const blob=await res.blob();const file=new File([blob],`${q.reference}.pdf`,{type:'application/pdf'});
 if(navigator.canShare&&navigator.canShare({files:[file]})){try{await navigator.share({files:[file],title:`Orçamento ${q.reference}`,text:'Segue o orçamento solicitado.'});return}catch(e){if(e.name==='AbortError')return}}
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`${q.reference}.pdf`;a.click();URL.revokeObjectURL(a.href);alert('PDF descarregado. Podes anexá-lo no WhatsApp ou email.');
}
async function copySummary(q){const c=q.calculation;const t=`ORÇAMENTO ${q.reference}\nCliente: ${q.clientName||''}\nObra: ${q.description}\nLocal: ${q.concelho}, ${q.district}\nTotal sem IVA: ${euro(c.net)}\nIVA (${c.vatPct}%): ${euro(c.vat)}\nTOTAL: ${euro(c.total)}\nPrazo: ${q.duration||'A confirmar'}\nValidade: ${q.validity||'15 dias'}`;await navigator.clipboard.writeText(t);alert('Resumo copiado.')}
$('#quoteForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),b=Object.fromEntries(f.entries());['wallArea','travel','indirectPct','contingencyPct','marginPct','vatPct'].forEach(k=>b[k]=Number(b[k]||0));$('#generate').disabled=true;$('#generate').textContent='A pesquisar e calcular...';try{const q=await api('/api/quotes',{method:'POST',body:JSON.stringify(b)});renderQuote(q);$('#result').scrollIntoView({behavior:'smooth'});}catch(err){alert(err.message)}finally{$('#generate').disabled=false;$('#generate').textContent='Pesquisar e gerar orçamento'}};

function editQuote(q){
  editingQuoteId=q.id;
  const f=$('#quoteForm');
  f.reset();

  Object.entries(q).forEach(([k,v])=>{
    const el=f.elements.namedItem(k);
    if(el && (typeof v==='string' || typeof v==='number'))
      el.value=v;
  });

  $('#clientSelect').value='';
  quoteLines=Array.isArray(q.lines)?q.lines.map(l=>({...l})):[];
  $('#generate').textContent='Guardar alterações e recalcular';
  $('#result').classList.add('hidden');
  renderQuoteLines();
  tab('create');
  f.scrollIntoView({behavior:'smooth'});
}

async function loadHistory(){
  try{
    const list=await api('/api/quotes');
    $('#historyList').innerHTML=list.length?list.map(q=>
      `<div class="quote-card">
        <b>${esc(q.reference)} · ${euro(q.calculation.total)}</b>
        <p>${esc(q.clientName||'Sem nome')} · ${esc(q.concelho)}, ${esc(q.district)}</p>
        <p class="hint">${new Date(q.createdAt).toLocaleString('pt-PT')}</p>
        <div class="actions">
          <button class="secondary" data-open="${escAttr(q.id)}">Abrir</button>
          <button class="secondary" data-edit-quote="${escAttr(q.id)}">Editar</button>
          <button class="secondary" data-duplicate-quote="${escAttr(q.id)}">Duplicar</button>
          <button class="secondary" data-pdf="${escAttr(q.id)}">PDF</button>
          <button class="secondary" data-delete-quote="${escAttr(q.id)}">Eliminar</button>
        </div>
      </div>`
    ).join(''):'<p class="hint">Ainda não existem orçamentos guardados.</p>';

    document.querySelectorAll('[data-open]').forEach(b=>b.onclick=async()=>{
      try{
        const q=await api('/api/quotes/'+b.dataset.open);
        tab('create');
        renderQuote(q);
      }catch(e){alert(e.message)}
    });

    document.querySelectorAll('[data-edit-quote]').forEach(b=>b.onclick=async()=>{
      try{
        const q=await api('/api/quotes/'+b.dataset.editQuote);
        editQuote(q);
      }catch(e){alert(e.message)}
    });

    document.querySelectorAll('[data-duplicate-quote]').forEach(b=>b.onclick=async()=>{
      if(!confirm('Criar uma cópia deste orçamento?'))return;
      try{
        const q=await api('/api/quotes/'+b.dataset.duplicateQuote+'/duplicate',{
          method:'POST',
          body:JSON.stringify({})
        });
        alert('Cópia criada: '+q.reference);
        await loadHistory();
      }catch(e){alert(e.message)}
    });

    document.querySelectorAll('[data-pdf]').forEach(b=>b.onclick=async()=>{
      try{
        const q=await api('/api/quotes/'+b.dataset.pdf);
        await sharePdf(q);
      }catch(e){alert(e.message)}
    });

    document.querySelectorAll('[data-delete-quote]').forEach(b=>b.onclick=async()=>{
      if(!confirm('Eliminar definitivamente este orçamento?'))return;
      try{
        await api('/api/quotes/'+b.dataset.deleteQuote,{method:'DELETE'});
        await loadHistory();
      }catch(e){alert(e.message)}
    });
  }catch(e){
    $('#historyList').innerHTML='<p class="hint">Erro ao carregar histórico: '+esc(e.message)+'</p>';
  }
}

async function loadSettings(){const s=await api('/api/settings');Object.entries(s).forEach(([k,v])=>{const el=$(`[name="${k}"]`);if(el)el.value=v||''})}
$('#settingsForm').onsubmit=async e=>{e.preventDefault();const b=Object.fromEntries(new FormData(e.target).entries());await api('/api/settings',{method:'PUT',body:JSON.stringify(b)});alert('Dados guardados.')};


// Gestão de clientes
function resetClientForm(){
  $('#clientForm').reset();
  $('#clientForm [name="id"]').value='';
  $('#saveClient').textContent='Guardar cliente';
}
async function loadClients(){
  try{
    const list=await api('/api/clients');
    $('#clientList').innerHTML=list.length?list.map(c=>
      '<div class="quote-card"><b>'+esc(c.name)+'</b>'+
      '<p>'+esc(c.company||'')+(c.nif?' · NIF '+esc(c.nif):'')+'</p>'+
      '<p class="hint">'+esc(c.phone||'')+(c.email?' · '+esc(c.email):'')+'</p>'+
      '<p class="hint">'+esc(c.address||'')+(c.postalCode?' · '+esc(c.postalCode):'')+'</p>'+
      '<div class="actions"><button class="secondary" data-edit-client="'+escAttr(c.id)+'">Editar</button><button class="secondary" data-delete-client="'+escAttr(c.id)+'">Eliminar</button></div></div>'
    ).join(''):'<p class="hint">Ainda não existem clientes guardados.</p>';
    document.querySelectorAll('[data-edit-client]').forEach(b=>b.onclick=async()=>{
      try{
        const c=await api('/api/clients/'+b.dataset.editClient);
        const f=$('#clientForm');
        Object.keys(c).forEach(k=>{if(f.elements[k])f.elements[k].value=c[k]??''});
        $('#saveClient').textContent='Guardar alterações';
        f.scrollIntoView({behavior:'smooth'});
      }catch(e){alert(e.message)}
    });
    document.querySelectorAll('[data-delete-client]').forEach(b=>b.onclick=async()=>{
      if(!confirm('Eliminar este cliente?'))return;
      try{await api('/api/clients/'+b.dataset.deleteClient,{method:'DELETE'});await loadClients()}
      catch(e){alert(e.message)}
    });
  }catch(e){$('#clientList').innerHTML='<p class="hint">Erro ao carregar clientes: '+esc(e.message)+'</p>'}
}
$('#clientForm').onsubmit=async e=>{
  e.preventDefault();
  const f=e.target,b=Object.fromEntries(new FormData(f).entries()),id=b.id;
  delete b.id;
  const button=$('#saveClient');button.disabled=true;
  try{
    await api(id?'/api/clients/'+id:'/api/clients',{
      method:id?'PUT':'POST',body:JSON.stringify(b)
    });
    resetClientForm();await loadClients();alert('Cliente guardado com sucesso.');
  }catch(err){alert(err.message)}
  finally{button.disabled=false}
};
$('#cancelClient').onclick=resetClientForm;

// Gestão do catálogo
function resetCatalogForm(){
  $('#catalogForm').reset();
  $('#catalogForm [name="id"]').value='';
  $('#saveCatalog').textContent='Guardar artigo';
}
async function loadCatalog(){
  try{
    const list=await api('/api/catalog');
    const kinds={material:'Material',labor:'Mão de obra',service:'Serviço'};
    $('#catalogList').innerHTML=list.length?list.map(a=>
      '<div class="quote-card"><b>'+esc(a.name)+'</b>'+
      '<p>'+esc(a.category||'Geral')+' · '+esc(kinds[a.kind]||a.kind)+'</p>'+
      '<p class="total">'+euro(a.unitPrice)+' <small>/ '+esc(a.unit||'un.')+'</small></p>'+
      '<p class="hint">'+esc(a.supplier||'Sem fornecedor indicado')+' · '+esc(a.source||'')+'</p>'+
      '<div class="actions"><button class="secondary" data-edit-catalog="'+escAttr(a.id)+'">Editar</button><button class="secondary" data-delete-catalog="'+escAttr(a.id)+'">Eliminar</button></div></div>'
    ).join(''):'<p class="hint">Ainda não existem artigos no catálogo.</p>';
    document.querySelectorAll('[data-edit-catalog]').forEach(b=>b.onclick=async()=>{
      try{
        const a=await api('/api/catalog/'+b.dataset.editCatalog);
        const f=$('#catalogForm');
        Object.keys(a).forEach(k=>{if(f.elements[k])f.elements[k].value=a[k]??''});
        $('#saveCatalog').textContent='Guardar alterações';
        f.scrollIntoView({behavior:'smooth'});
      }catch(e){alert(e.message)}
    });
    document.querySelectorAll('[data-delete-catalog]').forEach(b=>b.onclick=async()=>{
      if(!confirm('Eliminar este artigo do catálogo?'))return;
      try{await api('/api/catalog/'+b.dataset.deleteCatalog,{method:'DELETE'});await loadCatalog()}
      catch(e){alert(e.message)}
    });
  }catch(e){$('#catalogList').innerHTML='<p class="hint">Erro ao carregar catálogo: '+esc(e.message)+'</p>'}
}
$('#catalogForm').onsubmit=async e=>{
  e.preventDefault();
  const f=e.target,b=Object.fromEntries(new FormData(f).entries()),id=b.id;
  delete b.id;b.unitPrice=Number(b.unitPrice);
  const button=$('#saveCatalog');button.disabled=true;
  try{
    await api(id?'/api/catalog/'+id:'/api/catalog',{
      method:id?'PUT':'POST',body:JSON.stringify(b)
    });
    resetCatalogForm();await loadCatalog();alert('Artigo guardado com sucesso.');
  }catch(err){alert(err.message)}
  finally{button.disabled=false}
};
$('#cancelCatalog').onclick=resetCatalogForm;



// INTEGRACAO CLIENTES E CATALOGO NO ORCAMENTO
let quoteCatalog = [];
let quoteClients = [];
let quoteLines = [];
let editingQuoteId=null;

function renderQuoteLines(){
  const list = $('#quoteLinesList');
  if(!quoteLines.length){
    list.innerHTML='<p class="hint">Ainda não adicionaste artigos. Podes continuar a usar o cálculo automático existente.</p>';
  } else {
    list.innerHTML=quoteLines.map((l,i)=>
      '<div class="quote-card">'+
      '<b>'+esc(l.description)+'</b>'+
      '<div class="grid two">'+
      '<label>Quantidade<input type="number" min="0.01" step="0.01" data-line-qty="'+i+'" value="'+escAttr(l.qty)+'"></label>'+
      '<label>Preço unitário (€)<input type="number" min="0" step="0.01" data-line-price="'+i+'" value="'+escAttr(l.unitPrice)+'"></label>'+
      '</div>'+
      '<p class="hint">'+esc(l.unit)+' · '+euro(Number(l.qty)*Number(l.unitPrice))+'</p>'+
      '<button type="button" class="secondary" data-line-remove="'+i+'">Remover</button>'+
      '</div>'
    ).join('');
  }

  const total=quoteLines.reduce((s,l)=>s+(Number(l.qty)||0)*(Number(l.unitPrice)||0),0);
  $('#quoteLinesTotal').textContent='Subtotal dos artigos: '+euro(total);

  document.querySelectorAll('[data-line-remove]').forEach(b=>{
    b.onclick=()=>{
      quoteLines.splice(Number(b.dataset.lineRemove),1);
      renderQuoteLines();
    };
  });

  document.querySelectorAll('[data-line-qty]').forEach(el=>{
    el.onchange=()=>{
      quoteLines[Number(el.dataset.lineQty)].qty=Math.max(0,Number(el.value)||0);
      renderQuoteLines();
    };
  });

  document.querySelectorAll('[data-line-price]').forEach(el=>{
    el.onchange=()=>{
      quoteLines[Number(el.dataset.linePrice)].unitPrice=Math.max(0,Number(el.value)||0);
      renderQuoteLines();
    };
  });
}

async function loadQuoteOptions(){
  try{
    const results=await Promise.all([
      api('/api/clients'),
      api('/api/catalog')
    ]);

    quoteClients=results[0];
    quoteCatalog=results[1];

    $('#clientSelect').innerHTML=
      '<option value="">— Introduzir cliente manualmente —</option>'+
      quoteClients.map(c=>
        '<option value="'+escAttr(c.id)+'">'+
        esc(c.name)+(c.company?' — '+esc(c.company):'')+
        '</option>'
      ).join('');

    $('#catalogSelect').innerHTML=
      '<option value="">— Selecionar artigo —</option>'+
      quoteCatalog.map((a,i)=>
        '<option value="'+i+'">'+esc(a.name)+' · '+euro(a.unitPrice)+' / '+esc(a.unit||'un.')+'</option>'
      ).join('');

  }catch(e){
    console.error('Erro ao carregar clientes e catálogo:',e);
    $('#clientSelect').innerHTML='<option value="">Erro ao carregar clientes</option>';
    $('#catalogSelect').innerHTML='<option value="">Erro ao carregar catálogo</option>';
  }
}

$('#clientSelect').onchange=()=>{
  const client=quoteClients.find(c=>c.id===$('#clientSelect').value);
  if(!client)return;

  const name=client.company
    ? client.name+' — '+client.company
    : client.name;

  $('#quoteForm [name="clientName"]').value=name||'';
};

$('#addQuoteLine').onclick=()=>{
  const index=$('#catalogSelect').value;
  if(index===''){
    alert('Seleciona primeiro um artigo do catálogo.');
    return;
  }

  const article=quoteCatalog[Number(index)];
  const qty=Number($('#lineQty').value);

  if(!article || !Number.isFinite(qty) || qty<=0){
    alert('Confirma o artigo e introduz uma quantidade válida.');
    return;
  }

  quoteLines.push({
    id:article.id,
    description:article.name,
    unit:article.unit||'un.',
    qty,
    unitPrice:Number(article.unitPrice)||0,
    kind:article.kind==='labor'?'labor':'material',
    source:article.source||article.supplier||'Catálogo próprio'
  });

  renderQuoteLines();
  $('#lineQty').value='1';
};


$('#quoteForm').onsubmit=async e=>{
  e.preventDefault();
  const f=new FormData(e.target);
  const b=Object.fromEntries(f.entries());

  ['wallArea','travel','indirectPct','contingencyPct','marginPct','vatPct']
    .forEach(k=>b[k]=Number(b[k]||0));

  if(quoteLines.length)
    b.lines=quoteLines.map(l=>({...l}));

  const isEditing=Boolean(editingQuoteId);
  const button=$('#generate');
  button.disabled=true;
  button.textContent=isEditing?'A guardar alterações...':'A pesquisar e calcular...';

  try{
    const url=isEditing?'/api/quotes/'+editingQuoteId:'/api/quotes';
    const q=await api(url,{
      method:isEditing?'PUT':'POST',
      body:JSON.stringify(b)
    });

    editingQuoteId=null;
    button.textContent='Pesquisar e gerar orçamento';
    renderQuote(q);
    $('#result').scrollIntoView({behavior:'smooth'});
  }catch(err){
    alert(err.message);
  }finally{
    button.disabled=false;
    button.textContent='Pesquisar e gerar orçamento';
  }
};

renderQuoteLines();
loadQuoteOptions();

