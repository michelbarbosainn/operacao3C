function interpretar(texto){
 let dia='',lista=[]
 for(let line of texto.split(/\r?\n/)){
  line=line.replace(/^\s*\[?\d{1,2}:\d\d(?:\s*,\s*\d{1,2}\/\d{1,2}\/\d{2,4})?\]?\s*/,'').replace(/\b\d{1,2}:\d\d\b/g,'').trim()
  if(!line)continue
  let data=line.match(/\b(\d{1,2})[\/.\-](\d{1,2})(?:[\/.\-](\d{4}|\d{2}))?\b/)
  if(data){
   let [,d,m,y]=data
   dia=[y?(y.length===2?'20':'')+y:new Date().getFullYear(),m.padStart(2,'0'),d.padStart(2,'0')].join('-')
   line=line.replace(data[0],'')
  }
  let valor=line.match(/(?:R\s*\$\s*|di[aá]ria\s*[:=]?\s*)(\d+(?:\.\d{3})*(?:,\d{1,2})?)/i)||line.match(/(?:^|\s)(\d{1,4}(?:[,.]\d\d)?)\s*$/)
  if(valor)line=line.replace(valor[0],' ')
  line=line.replace(/^.*?:\s*/,'').replace(/^[\s\W\d_]*(?=[A-Za-zÀ-ÿ])/,'').replace(/^(segunda|ter[cç]a|quarta|quinta|sexta|s[aá]bado|domingo)(-feira)?\s*/i,'').trim()
  if(!line||/^(dia|data|total|pix|valor|hoje|ontem|equipe|diárias?)\b/i.test(line))continue
  let atividade=line.match(/\b(motorista|ajudante|conferente|auxiliar)\b/i)?.[0]||''
  line=line.replace(atividade,'').replace(/\b(trabalhou|di[aá]ria|presente)\b/gi,'')
  for(let nome of line.split(/\s+e\s+|[,;\n]/i)){
   nome=nome.replace(/^[\s\-–|]+|[\s\-–|]+$/g,'')
   if(/[a-zÀ-ÿ]/i.test(nome))lista.push([dia,nome,valor?.[1]||'',atividade,''])
  }
 }
 return lista
}
function conversa(){
 ask('Importar conversa','<p>Selecione prints ou cole mensagens. As imagens são lidas neste aparelho. Confira as datas, inclusive o ano sugerido, nomes e valores.</p><input type=file accept="image/*" multiple id=fotos><p id=progresso></p><textarea id=texto style="width:100%;height:180px" placeholder="14/12/2026&#10;Ana Silva - ajudante R$ 150,00&#10;João Souza - motorista R$ 200,00"></textarea>','Gerar prévia',()=>previa(interpretar($('texto').value),$('texto').value))
 let fotos=$('fotos'),box=$('texto'),msg=$('progresso')
 fotos.onchange=async()=>{
  let w
  confirmBtn.disabled=true;fotos.disabled=true
  try{
   msg.textContent='Preparando leitura…'
   let root=new URL('./lib/ocr/',location.href).href
   w=await Tesseract.createWorker('por',1,{workerPath:root+'worker.min.js',langPath:root.slice(0,-1),corePath:root+'tesseract-core-lstm.wasm.js',workerBlobURL:false})
   let i=0
   for(let f of fotos.files){
    msg.textContent='Lendo imagem '+(++i)+' de '+fotos.files.length
    let result=await w.recognize(f)
    box.value+='\n'+result.data.text
   }
   msg.textContent='Confira o texto antes de gerar a prévia.'
  }catch(e){msg.textContent='Falha na leitura. Tente um print recortado ou cole o texto.'}
  finally{w?.terminate();fotos.disabled=false;if(box.isConnected)confirmBtn.disabled=false}
 }
}
function previa(list,source){
 if(!list.length)throw Error('Não encontrei nomes. Revise o texto.')
 ask('Revisar diárias','<details><summary>Ver texto original</summary><pre style="white-space:pre-wrap">'+esc(source)+'</pre></details><p>As sugestões podem conter erros. Remova linhas indevidas e complete os campos em branco. Use uma linha por dia e pessoa.</p><button type=button id=addRow>＋ Linha</button><div id=review></div><label><span><input type=checkbox required> Conferi os nomes, as datas e os valores.</span></label>','Importar diárias',()=>{
 let added=[]
 for(let line of $('review').children)added.push(record([...line.querySelectorAll('input')].map(i=>i.value),rows.concat(added)))
 if(!added.length)throw Error('Inclua uma diária.')
 return save(rows.concat(added))
 })
 function add(values){
 let line=document.createElement('fieldset')
 line.style='border:1px solid #dae5f2;border-radius:10px;margin:8px 0;display:flex;flex-wrap:wrap;gap:4px;min-width:0'
 line.innerHTML=headers.map((h,j)=>'<label style="margin:2px;font-size:12px">'+h+'<input style="width:135px" '+(j===0?'type=date':'')+(j<3?' required':'')+' value="'+esc(values[j])+'"></label>').join('')+'<button type=button>Remover</button>'
 line.querySelector('button').onclick=()=>line.remove();$('review').append(line)
 }
 list.forEach(add);$('addRow').onclick=()=>add([])
}
