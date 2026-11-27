# ORÇAMENTO PRO — projeto Android + servidor local

Aplicação para preparar orçamentos de construção civil em Portugal, com pesquisa de preços configurável, cálculo de quantidades/custos, histórico e exportação/partilha de PDF.

## Estado desta entrega

Esta é a **primeira entrega funcional do projeto-fonte**. Inclui:
- Interface web responsiva (abre dentro da aplicação Android).
- API Node.js sem dependências externas obrigatórias.
- Persistência local em JSON.
- Motor de estimativa com itens, mão de obra, deslocação, custos indiretos, margem e IVA.
- Pesquisa de preços através da API Tavily (opcional; requer chave própria).
- PDF simples gerado pelo servidor e partilhável através do menu Android.
- Projeto Android WebView para compilar como APK.

**Não é correto chamar-lhe ainda uma versão 100% pronta para uso comercial.** Não foi possível compilar/testar um APK neste ambiente porque não há Android SDK nem Gradle instalados. A pesquisa de mercado também exige uma chave de pesquisa válida e validação humana das fontes e dos preços. O ZIP contém o código e os passos para compilar no computador com Android Studio ou num ambiente Android/Termux preparado.

## Requisitos
- Android 8 ou superior (projeto configurado para API 26+).
- Termux instalado a partir de uma fonte atualizada (F-Droid ou GitHub oficial).
- Node.js no Termux: `pkg update && pkg install nodejs`.
- Para pesquisa automática online: chave Tavily (https://tavily.com/). Sem chave, a aplicação continua a funcionar com estimativas manuais/guardadas e assinala que não houve pesquisa online.

## Iniciar o servidor no Termux
1. Extrair o ZIP para uma pasta acessível.
2. No Termux, entrar na pasta `server`.
3. Executar:
   ```
   node server.js
   ```
4. Abrir a aplicação Android ORÇAMENTO PRO. O servidor usa `http://127.0.0.1:8787`.

Para configurar pesquisa:
- Copiar `server/.env.example` para `server/.env`.
- Inserir `TAVILY_API_KEY=...`.
- Reiniciar o servidor.
- A chave fica no servidor local, não no código da interface.

## Compilar o APK
Abrir a pasta `android/` no Android Studio num computador com Android SDK e Gradle. Sincronizar e compilar `app > Build > Build APK(s)`. O APK de debug fica normalmente em:
`android/app/build/outputs/apk/debug/app-debug.apk`

O projeto não inclui um APK pré-compilado, porque este ambiente não tem a toolchain Android necessária. Não instale APKs obtidos de fontes desconhecidas.

## Como usar
- Preencher a descrição, distrito e concelho.
- Indicar medidas/áreas quando conhecidas. Sem medidas, o motor usa pressupostos conservadores e identifica-os no orçamento.
- Escolher margens, IVA e condições.
- Gerar orçamento.
- Rever preços e fontes. A pesquisa online devolve referências, não garante disponibilidade nem preço final de fornecedor.
- Exportar PDF e usar Partilhar para WhatsApp, email, Drive, etc.

## Limites importantes
- Os valores são estimativas e não substituem visita técnica, medições, propostas vinculativas de fornecedores ou validação fiscal/jurídica.
- O IVA é configurável; confirme o enquadramento fiscal aplicável à obra e ao prestador.
- A aplicação não promete tornar um orçamento impossível de contestar. Produz documentação mais clara, rastreável e fundamentada.
- Não introduza dados pessoais desnecessários dos clientes.
