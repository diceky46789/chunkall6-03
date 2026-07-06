const STORAGE_KEY="chunkFlashcardProV6";
let state={decks:[],folders:[],activeDeckId:null,cards:[],filteredCards:[],index:0,flipped:false,direction:"en-ja",unitMode:"chunk",favoriteOnly:false,weakOnly:false,dueOnly:false,shuffle:false,dark:false,showSentence:false,history:[],startedAt:Date.now()};
let slideshow={running:false,paused:false};

const $=id=>document.getElementById(id);

function save(){localStorage.setItem(STORAGE_KEY,JSON.stringify(state));}
function load(){try{const s=JSON.parse(localStorage.getItem(STORAGE_KEY));if(s){state={...state,...s};}}catch(e){} ensureRootFolder();}
function uid(){return "id_"+Math.random().toString(36).slice(2)+"_"+Date.now();}

function parseCSV(text){
  const rows=[]; let row=[], cell="", q=false;
  for(let i=0;i<text.length;i++){
    const c=text[i], n=text[i+1];
    if(c==='"' && q && n==='"'){cell+='"'; i++;}
    else if(c==='"'){q=!q;}
    else if(c==="," && !q){row.push(cell); cell="";}
    else if((c==="\n"||c==="\r") && !q){
      if(c==="\r" && n==="\n") i++;
      row.push(cell); cell="";
      if(row.some(x=>x.trim()!=="")) rows.push(row);
      row=[];
    }else cell+=c;
  }
  row.push(cell);
  if(row.some(x=>x.trim()!=="")) rows.push(row);
  if(!rows.length) return [];
  const headers=rows[0].map(h=>h.trim());
  return rows.slice(1).map(r=>{
    const obj={};
    headers.forEach((h,i)=>obj[h]=(r[i]||"").trim());
    return obj;
  });
}

function defaultSrs(){return{reviewCount:0,again:0,hard:0,good:0,easy:0,due:Date.now(),last:null,intervalDays:0};}
function normalizeCards(rows,deckId){
  return rows.map((r,i)=>({
    cardId: deckId+"_"+i,
    deckId,
    id:r.id||"",
    category:r.category||"",
    sentence_en:r.sentence_en||"",
    sentence_ja:r.sentence_ja||"",
    chunk_no:r.chunk_no||String(i+1),
    chunk_type:r.chunk_type||"その他",
    chunk_en:r.chunk_en||"",
    chunk_ja:r.chunk_ja||"",
    vocab:r.vocab||"",
    vocab_ja:r.vocab_ja||"",
    vocab_explanation:r.vocab_explanation||"",
    grammar_explanation:r.grammar_explanation||"",
    audio_text_en:r.audio_text_en||r.chunk_en||r.sentence_en||"",
    audio_text_ja:r.audio_text_ja||r.chunk_ja||r.sentence_ja||"",
    note:r.note||"",
    favorite:false,
    weak:false,
    ok:false,
    srs:defaultSrs()
  })).filter(c=>c.chunk_en||c.chunk_ja||c.sentence_en);
}

function ensureSrs(){
  state.decks.forEach(d=>d.cards.forEach(c=>{if(!c.srs)c.srs=defaultSrs();}));
}


function ensureRootFolder(){
  if(!state.folders) state.folders=[];
  if(!state.folders.find(f=>f.id==="root")) state.folders.unshift({id:"root",name:"すべて",parentId:null,created:Date.now()});
  state.decks.forEach(d=>{ if(!d.folderId) d.folderId="root"; });
}
function folderPath(id){
  const parts=[]; let f=state.folders.find(x=>x.id===id)||state.folders.find(x=>x.id==="root"); let guard=0;
  while(f && guard<30){ if(f.id!=="root") parts.unshift(f.name); f=state.folders.find(x=>x.id===f.parentId); guard++; }
  return parts.length?parts.join(" / "):"すべて";
}
function descendantFolderIds(id){
  const out=[id]; const walk=pid=>state.folders.filter(f=>f.parentId===pid).forEach(ch=>{out.push(ch.id);walk(ch.id);});
  walk(id); return out;
}
function folderOptions(selected="root", includeRoot=true){
  const nodes=[]; const walk=(pid,depth)=>state.folders.filter(f=>f.parentId===pid).sort((a,b)=>a.name.localeCompare(b.name,"ja")).forEach(f=>{nodes.push({id:f.id,name:"　".repeat(depth)+f.name});walk(f.id,depth+1);});
  if(includeRoot) nodes.push({id:"root",name:"すべて"});
  walk("root",1);
  return nodes.map(n=>`<option value="${n.id}" ${n.id===selected?"selected":""}>${escapeHtml(n.name)}</option>`).join("");
}
function renderFolders(){
  if($("parentFolderSelect")) $("parentFolderSelect").innerHTML=folderOptions("root",true);
  if($("folderTree")) $("folderTree").innerHTML=`<div class="folder-tree">${renderFolderNode("root")}</div>`;
}
function renderFolderNode(id){
  const f=state.folders.find(x=>x.id===id); if(!f) return "";
  const children=state.folders.filter(x=>x.parentId===id).sort((a,b)=>a.name.localeCompare(b.name,"ja"));
  const decks=state.decks.filter(d=>(d.folderId||"root")===id);
  const allDecks=state.decks.filter(d=>descendantFolderIds(id).includes(d.folderId||"root"));
  const childHtml=children.map(ch=>renderFolderNode(ch.id)).join("");
  const isRoot=id==="root";
  return `<div class="folder-node"><div class="folder-header"><div><div class="folder-name">${isRoot?"📚":"📁"} ${escapeHtml(f.name)}</div><div class="folder-count">直下 ${decks.length} CSV / 配下合計 ${allDecks.length} CSV</div></div><div class="row"><button class="mini-btn ghost-btn" onclick="setParentAndFocus('${id}')">子フォルダ作成</button>${isRoot?"":`<button class="mini-btn danger-btn" onclick="deleteFolder('${id}')">削除</button>`}</div></div>${decks.length?`<div class="breadcrumb">${decks.map(d=>"・"+escapeHtml(d.name)).join("<br>")}</div>`:""}${childHtml?`<div class="folder-children">${childHtml}</div>`:""}</div>`;
}
function setParentAndFocus(id){$("parentFolderSelect").value=id;$("newFolderName").focus();}
function addFolder(){
  const name=$("newFolderName").value.trim(); if(!name) return alert("フォルダ名を入力してください。");
  const parentId=$("parentFolderSelect").value||"root";
  state.folders.push({id:uid(),name,parentId,created:Date.now()});
  $("newFolderName").value=""; save(); renderAll(); showScreen("folderScreen");
}
function deleteFolder(id){
  const ids=descendantFolderIds(id);
  if(state.decks.some(d=>ids.includes(d.folderId||"root"))) return alert("このフォルダまたは子フォルダ内にCSVがあります。先にCSVを移動してください。");
  if(!confirm("このフォルダと子フォルダを削除しますか？")) return;
  state.folders=state.folders.filter(f=>!ids.includes(f.id)); save(); renderAll(); showScreen("folderScreen");
}
function openMoveDialog(deckId){
  $("moveDeckId").value=deckId; const d=state.decks.find(x=>x.id===deckId);
  $("moveFolderSelect").innerHTML=folderOptions(d?.folderId||"root",true);
  $("moveDialog").showModal();
}
function moveDeck(){
  const d=state.decks.find(x=>x.id===$("moveDeckId").value);
  if(d) d.folderId=$("moveFolderSelect").value||"root";
  save(); renderAll();
}

function renderTabs(){
  document.querySelectorAll(".tab").forEach(btn=>{
    btn.onclick=()=>{
      document.querySelectorAll(".tab").forEach(b=>b.classList.remove("active"));
      document.querySelectorAll(".screen").forEach(s=>s.classList.remove("active"));
      btn.classList.add("active");
      $(btn.dataset.screen).classList.add("active");
      if(btn.dataset.screen==="statsScreen") renderStats(); if(btn.dataset.screen==="folderScreen") renderFolders();
    };
  });
}

function renderLibrary(){
  if($("importFolderSelect")) $("importFolderSelect").innerHTML=folderOptions("root",true);
  if($("libraryFolderFilter")) $("libraryFolderFilter").innerHTML='<option value="">全フォルダ</option>'+folderOptions("root",true);
  const list=$("libraryList");
  let visibleDecks=[...state.decks];
  const lf=$("libraryFolderFilter")?.value||""; const lq=($("librarySearch")?.value||"").trim().toLowerCase();
  if(lf){const ids=descendantFolderIds(lf); visibleDecks=visibleDecks.filter(d=>ids.includes(d.folderId||"root"));}
  if(lq) visibleDecks=visibleDecks.filter(d=>(d.name+" "+d.cards.map(c=>Object.values(c).join(" ")).join(" ")).toLowerCase().includes(lq));
  if(!visibleDecks.length){list.innerHTML='<p class="help">まだCSVがありません。サンプルCSVを読み込んで試せます。</p>'; return;}
  list.innerHTML=visibleDecks.map(d=>{
    const total=d.cards.length, done=d.cards.filter(c=>c.srs&&c.srs.reviewCount>0).length;
    const pct=total?Math.round(done/total*100):0;
    return `<div class="library-item">
    <h3>${escapeHtml(d.name)}</h3>
    <div class="folder-path">📁 ${escapeHtml(folderPath(d.folderId||"root"))}</div><p>${total}チャンク / 学習済み ${done} / 進捗 ${pct}%</p>
    <div class="bar-bg"><div class="bar" style="width:${pct}%"></div></div>
    <div class="row">
      <button class="primary-btn" onclick="selectDeck('${d.id}')">このCSVで練習</button>
      <button class="ghost-btn" onclick="resumeDeck('${d.id}')">前回の続き</button>
      <button class="ghost-btn" onclick="openMoveDialog('${d.id}')">移動</button>
      <button class="danger-btn" onclick="deleteDeck('${d.id}')">削除</button>
    </div>
  </div>`;
  }).join("");
}

function renderDeckSelect(){
  const sel=$("deckSelect");
  sel.innerHTML=state.decks.map(d=>`<option value="${d.id}">${escapeHtml(folderPath(d.folderId||"root"))} / ${escapeHtml(d.name)}（${d.cards.length}）</option>`).join("");
  if(state.activeDeckId) sel.value=state.activeDeckId;
}

function selectDeck(id){
  state.activeDeckId=id;
  const deck=state.decks.find(d=>d.id===id);
  state.cards=deck?deck.cards:[];
  state.index=deck?.lastIndex||0; state.flipped=false;
  buildFilters();
  applyFilters();
  save();
  showScreen("studyScreen");
}

function resumeDeck(id){selectDeck(id);}
function deleteDeck(id){
  if(!confirm("このCSVを削除しますか？")) return;
  state.decks=state.decks.filter(d=>d.id!==id);
  if(state.activeDeckId===id){state.activeDeckId=null;state.cards=[];state.filteredCards=[];}
  save(); renderAll();
}

function buildFilters(){
  const types=[...new Set(state.cards.map(c=>c.chunk_type).filter(Boolean))].sort();
  $("typeFilter").innerHTML='<option value="">全チャンク種類</option>'+types.map(t=>`<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join("");
  const cats=[...new Set(state.cards.map(c=>c.category).filter(Boolean))].sort();
  $("categoryFilter").innerHTML='<option value="">全カテゴリ</option>'+cats.map(t=>`<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join("");
}


function makePracticeUnits(cards){
  const mode=state.unitMode||"chunk";
  if(mode==="chunk") return cards;
  const groups={};
  cards.forEach(c=>{
    const key=(c.id||c.sentence_en||c.sentence_ja||c.cardId)+"__"+(c.sentence_en||c.sentence_ja||"");
    if(!groups[key]) groups[key]=[];
    groups[key].push(c);
  });
  const units=[];
  Object.values(groups).forEach(group=>{
    group.sort((a,b)=>(parseInt(a.chunk_no)||0)-(parseInt(b.chunk_no)||0));
    if(mode==="sentence"){
      units.push(makeUnitFromGroup(group,0,group.length,"文全体"));
    }else if(mode==="half"){
      const mid=Math.ceil(group.length/2);
      if(mid>0) units.push(makeUnitFromGroup(group,0,mid,"前半"));
      if(mid<group.length) units.push(makeUnitFromGroup(group,mid,group.length,"後半"));
    }else{
      const size=mode==="block3"?3:2;
      for(let i=0;i<group.length;i+=size){
        units.push(makeUnitFromGroup(group,i,Math.min(i+size,group.length),`${size}チャンクまとまり`));
      }
    }
  });
  return units.filter(Boolean);
}
function makeUnitFromGroup(group,start,end,label){
  const parts=group.slice(start,end);
  if(!parts.length) return null;
  const first=parts[0];
  const en=parts.map(p=>p.chunk_en).filter(Boolean).join(" ");
  const ja=parts.map(p=>p.chunk_ja).filter(Boolean).join(" / ");
  return {
    ...first,
    cardId:first.deckId+"_unit_"+(first.id||first.cardId)+"_"+start+"_"+end+"_"+(state.unitMode||"chunk"),
    sourceCardIds:parts.map(p=>p.cardId),
    isUnit:true,
    unitLabel:label,
    unitRange:`chunk ${parts[0].chunk_no}〜${parts[parts.length-1].chunk_no}`,
    chunk_no:`${parts[0].chunk_no}-${parts[parts.length-1].chunk_no}`,
    chunk_type:label,
    chunk_en:(state.unitMode==="sentence" ? (first.sentence_en||en) : en),
    chunk_ja:(state.unitMode==="sentence" ? (first.sentence_ja||ja) : ja),
    vocab:parts.map(p=>p.vocab).filter(Boolean).join(" / "),
    vocab_ja:parts.map(p=>p.vocab_ja).filter(Boolean).join(" / "),
    vocab_explanation:parts.map(p=>p.vocab_explanation).filter(Boolean).join("\n"),
    grammar_explanation:parts.map(p=>p.grammar_explanation).filter(Boolean).join("\n"),
    audio_text_en:(state.unitMode==="sentence" ? (first.sentence_en||en) : en),
    audio_text_ja:(state.unitMode==="sentence" ? (first.sentence_ja||ja) : ja),
    favorite:parts.some(p=>p.favorite),
    weak:parts.some(p=>p.weak),
    ok:parts.every(p=>p.ok),
    srs:first.srs
  };
}

function applyFilters(){
  let arr=makePracticeUnits([...state.cards]);
  const type=$("typeFilter").value, cat=$("categoryFilter").value, q=$("searchBox").value.trim().toLowerCase();
  const now=Date.now();
  if(type) arr=arr.filter(c=>c.chunk_type===type);
  if(cat) arr=arr.filter(c=>c.category===cat);
  if(q) arr=arr.filter(c=>Object.values(c).join(" ").toLowerCase().includes(q));
  if(state.favoriteOnly) arr=arr.filter(c=>c.favorite);
  if(state.weakOnly) arr=arr.filter(c=>c.weak);
  if(state.dueOnly) arr=arr.filter(c=>(c.srs?.due||0)<=now);
  if(state.shuffle) arr=arr.sort(()=>Math.random()-.5);
  state.filteredCards=arr;
  if(state.index>=arr.length) state.index=0;
  state.flipped=false;
  renderCard();
  updateFooter();
}

function getCurrent(){return state.filteredCards[state.index];}
function frontText(c){
  if(!c) return "";
  if(state.direction==="en-ja") return c.chunk_en || c.sentence_en;
  return c.chunk_ja || c.sentence_ja;
}
function backText(c){
  if(!c) return "";
  if(state.direction==="en-ja") return c.chunk_ja || c.sentence_ja;
  return c.chunk_en || c.sentence_en;
}
function renderCard(){
  const c=getCurrent();
  if(!c){
    $("cardMeta").textContent="カードがありません";
    $("cardFront").textContent="CSVを選ぶか、絞り込みを解除してください";
    $("cardBack").textContent="";
    $("cardNote").textContent="";
    renderSentenceBox(null);
    setProgress();
    return;
  }
  const due = c.srs?.due ? new Date(c.srs.due).toLocaleDateString() : "未設定";
  $("cardMeta").innerHTML=`${c.isUnit?'<span class="unit-badge">'+escapeHtml(c.unitLabel||"まとまり")+'</span>':""}${state.index+1}/${state.filteredCards.length}  ${escapeHtml(c.category||"未分類")} / ${escapeHtml(c.chunk_type||"その他")} / ${escapeHtml(c.unitRange||("chunk "+c.chunk_no))} / 復習 ${due}`;
  $("cardFront").textContent=frontText(c);
  $("cardBack").textContent=state.flipped?backText(c):"";
  const note=[];
  if(state.flipped){
    if(c.vocab) note.push(`単語・熟語: ${c.vocab}（${c.vocab_ja||""}）`);
    if(c.vocab_explanation) note.push(`語句解説: ${c.vocab_explanation}`);
    if(c.grammar_explanation) note.push(`構造: ${c.grammar_explanation}`);
    if(c.note) note.push(`メモ: ${c.note}`);
    if(c.isUnit) note.push(`まとまり: ${c.unitLabel}（${c.unitRange}）`);
    if(c.srs) note.push(`学習回数: ${c.srs.reviewCount} / 間隔: ${c.srs.intervalDays}日`);
  }
  $("cardNote").textContent=note.join("\n");
  $("favBtn").textContent=c.favorite?"★ お気に入り":"☆ お気に入り";
  $("weakBtn").textContent=c.weak?"苦手解除":"苦手";
  renderSentenceBox(c);
  setProgress();
  saveLastIndex();
}
function saveLastIndex(){
  const d=state.decks.find(x=>x.id===state.activeDeckId);
  if(d){d.lastIndex=state.index; d.lastStudied=Date.now();}
}

function renderSentenceBox(c){
  const box=$("sentenceBox");
  if(!box) return;
  if(!state.showSentence || !c){
    box.classList.add("hidden");
    if($("fullSentenceEn")) $("fullSentenceEn").textContent="";
    if($("fullSentenceJa")) $("fullSentenceJa").textContent="";
    return;
  }
  box.classList.remove("hidden");
  const en=c.sentence_en||c.chunk_en||"";
  const ja=c.sentence_ja||c.chunk_ja||"";
  $("fullSentenceEn").innerHTML=highlightChunk(en, c.chunk_en);
  $("fullSentenceJa").innerHTML=highlightChunk(ja, c.chunk_ja);
}
function highlightChunk(sentence, chunk){
  const safeSentence=escapeHtml(sentence||"");
  if(!sentence || !chunk) return safeSentence;
  const idx=sentence.indexOf(chunk);
  if(idx<0) return safeSentence;
  return escapeHtml(sentence.slice(0,idx))+'<span class="chunk-highlight">'+escapeHtml(chunk)+'</span>'+escapeHtml(sentence.slice(idx+chunk.length));
}

function setProgress(){
  const pct=state.filteredCards.length?((state.index+1)/state.filteredCards.length)*100:0;
  $("progressBar").style.width=pct+"%";
}

function flip(){state.flipped=!state.flipped; renderCard(); save();}
function next(){if(!state.filteredCards.length)return; state.index=(state.index+1)%state.filteredCards.length; state.flipped=false; renderCard(); save();}
function prev(){if(!state.filteredCards.length)return; state.index=(state.index-1+state.filteredCards.length)%state.filteredCards.length; state.flipped=false; renderCard(); save();}

function gradeCard(grade){
  const c=getCurrent(); if(!c)return;
  if(!c.srs)c.srs=defaultSrs();
  const now=Date.now();
  const day=86400000;
  c.srs.reviewCount++;
  c.srs[grade]=(c.srs[grade]||0)+1;
  c.srs.last=now;
  if(grade==="again"){c.srs.intervalDays=0;c.srs.due=now+10*60*1000;c.weak=true;c.ok=false;}
  if(grade==="hard"){c.srs.intervalDays=Math.max(1,Math.round((c.srs.intervalDays||0)*1.2)||1);c.srs.due=now+c.srs.intervalDays*day;c.weak=true;}
  if(grade==="good"){c.srs.intervalDays=(c.srs.intervalDays||0)<1?1:Math.round(c.srs.intervalDays*2.2);c.srs.due=now+c.srs.intervalDays*day;c.ok=true;c.weak=false;}
  if(grade==="easy"){c.srs.intervalDays=(c.srs.intervalDays||0)<1?3:Math.round(c.srs.intervalDays*3.0);c.srs.due=now+c.srs.intervalDays*day;c.ok=true;c.weak=false;}
  syncCard(c);
  state.history.unshift({time:now,deckId:c.deckId,cardId:c.cardId,grade,front:frontText(c),back:backText(c),type:c.chunk_type,category:c.category});
  state.history=state.history.slice(0,300);
  save();
  next();
}

function syncCard(c){
  const deck=state.decks.find(d=>d.id===c.deckId);
  if(deck){const dc=deck.cards.find(x=>x.cardId===c.cardId); if(dc) Object.assign(dc,c);}
}

function speak(text, lang){
  return new Promise(resolve=>{
    if(!text){resolve();return;}
    window.speechSynthesis.cancel();
    const u=new SpeechSynthesisUtterance(text);
    u.lang=lang;
    u.rate=parseFloat($("speechRate").value||"1");
    u.onend=resolve; u.onerror=resolve;
    window.speechSynthesis.speak(u);
  });
}
function delay(ms){return new Promise(r=>setTimeout(r,ms));}
function langForText(text){return /[ぁ-んァ-ン一-龥]/.test(text)?"ja-JP":"en-US";}

async function playCurrentByPattern(){
  const c=getCurrent(); if(!c)return;
  const pattern=$("playPattern").value;
  const between=parseInt($("betweenDelay").value,10);
  state.flipped=false; renderCard();
  if(pattern==="front") await speak(frontText(c), langForText(frontText(c)));
  if(pattern==="back") {state.flipped=true; renderCard(); await speak(backText(c), langForText(backText(c)));}
  if(pattern==="front-back"){
    await speak(frontText(c), langForText(frontText(c)));
    await delay(between);
    state.flipped=true; renderCard();
    await speak(backText(c), langForText(backText(c)));
  }
  if(pattern==="back-front"){
    await speak(backText(c), langForText(backText(c)));
    await delay(between);
    state.flipped=true; renderCard();
    await speak(frontText(c), langForText(frontText(c)));
  }
  if(pattern==="sentence"){
    $("cardFront").textContent=c.sentence_en||c.chunk_en;
    $("cardBack").textContent=c.sentence_ja||c.chunk_ja;
    await speak(c.sentence_en||c.chunk_en,"en-US");
    await delay(between);
    await speak(c.sentence_ja||c.chunk_ja,"ja-JP");
  }
  if(pattern==="build"){
    const same=state.cards.filter(x=>x.id===c.id && x.sentence_en===c.sentence_en).sort((a,b)=>(parseInt(a.chunk_no)||0)-(parseInt(b.chunk_no)||0));
    let acc="";
    for(const part of same){
      if(!slideshow.running) break;
      acc=(acc+" "+part.chunk_en).trim();
      $("cardFront").textContent=acc;
      $("cardBack").textContent=part.chunk_ja;
      await speak(acc,"en-US");
      await delay(400);
    }
  }
}

async function startSlideshow(){
  if(!state.filteredCards.length) return alert("練習カードがありません。");
  slideshow.running=true; slideshow.paused=false;
  $("audioStatus").textContent="連続再生中";
  while(slideshow.running){
    if(slideshow.paused){await delay(300); continue;}
    await playCurrentByPattern();
    if(!slideshow.running) break;
    await delay(parseInt($("cardDelay").value,10));
    next();
  }
  $("audioStatus").textContent="停止中";
}
function pauseSlideshow(){slideshow.paused=!slideshow.paused; $("audioStatus").textContent=slideshow.paused?"一時停止中":"連続再生中";}
function stopSlideshow(){slideshow.running=false; slideshow.paused=false; window.speechSynthesis.cancel(); $("audioStatus").textContent="停止中";}

function updateCardFlag(flag,val){
  const c=getCurrent(); if(!c)return;
  c[flag]=val===undefined?!c[flag]:val;
  syncCard(c);
  save(); renderCard();
}

function showScreen(id){
  document.querySelectorAll(".screen").forEach(s=>s.classList.remove("active"));
  document.querySelectorAll(".tab").forEach(t=>t.classList.toggle("active",t.dataset.screen===id));
  $(id).classList.add("active");
  if(id==="statsScreen") renderStats();
}

function renderStats(){
  const all=state.decks.flatMap(d=>d.cards);
  const reviewed=all.filter(c=>c.srs&&c.srs.reviewCount>0);
  const weak=all.filter(c=>c.weak);
  const fav=all.filter(c=>c.favorite);
  const due=all.filter(c=>(c.srs?.due||0)<=Date.now());
  $("statsSummary").innerHTML=[
    ["全カード",all.length],["学習済み",reviewed.length],["今日の復習",due.length],["苦手",weak.length],["お気に入り",fav.length],["フォルダ",Math.max(0,state.folders.length-1)],["履歴",state.history.length]
  ].map(([l,n])=>`<div class="stat-box"><div class="stat-num">${n}</div><div class="stat-label">${l}</div></div>`).join("");
  $("deckStats").innerHTML=state.decks.map(d=>{
    const total=d.cards.length, done=d.cards.filter(c=>c.srs&&c.srs.reviewCount>0).length, dueN=d.cards.filter(c=>(c.srs?.due||0)<=Date.now()).length;
    const pct=total?Math.round(done/total*100):0;
    return `<div class="deck-stat"><b>${escapeHtml(d.name)}</b><br><span class="help">${done}/${total} 学習済み / 今日の復習 ${dueN}</span><div class="bar-bg"><div class="bar" style="width:${pct}%"></div></div></div>`;
  }).join("");
  $("recentLog").innerHTML=(state.history||[]).slice(0,30).map(h=>`<div class="log-item">${new Date(h.time).toLocaleString()} / ${h.grade} / ${escapeHtml(h.front)}</div>`).join("")||'<p class="help">まだ履歴がありません。</p>';
}

function updateFooter(){$("footerInfo").textContent=`${state.filteredCards.length}カード / ${state.decks.length} CSV / ${Math.max(0,state.folders.length-1)} フォルダ`;}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[m]));}

function renderAll(){ensureRootFolder();ensureSrs();renderLibrary(); renderDeckSelect(); renderFolders(); buildFilters(); applyFilters(); if($("unitModeSelect")) $("unitModeSelect").value=state.unitMode||"chunk"; document.body.classList.toggle("dark",state.dark);}
function initEvents(){
  $("csvInput").addEventListener("change",async e=>{
    const files=[...e.target.files]; if(!files.length)return;
    const folderId=$("importFolderSelect")?.value||"root";
    for(const file of files){
      const text=await file.text();
      const rows=parseCSV(text);
      const deckId=uid();
      const cards=normalizeCards(rows,deckId);
      if(cards.length) state.decks.push({id:deckId,name:file.name,created:Date.now(),cards,lastIndex:0,lastStudied:null,folderId});
    }
    save(); renderAll();
    if(state.decks.length) selectDeck(state.decks[state.decks.length-1].id);
    e.target.value="";
  });
  if($("addFolderBtn")) $("addFolderBtn").onclick=addFolder;
  if($("libraryFolderFilter")) $("libraryFolderFilter").onchange=renderLibrary;
  if($("librarySearch")) $("librarySearch").oninput=renderLibrary;
  if($("moveConfirmBtn")) $("moveConfirmBtn").onclick=moveDeck;
  $("startDeckBtn").onclick=()=>selectDeck($("deckSelect").value);
  $("directionSelect").onchange=e=>{state.direction=e.target.value; state.flipped=false; renderCard(); save();};
  $("unitModeSelect").onchange=e=>{state.unitMode=e.target.value; state.index=0; state.flipped=false; applyFilters(); save();};
  ["typeFilter","categoryFilter","searchBox"].forEach(id=>$(id).addEventListener("input",applyFilters));
  $("shuffleBtn").onclick=()=>{state.shuffle=!state.shuffle; applyFilters();};
  $("favoriteOnlyBtn").onclick=()=>{state.favoriteOnly=!state.favoriteOnly; applyFilters();};
  $("weakOnlyBtn").onclick=()=>{state.weakOnly=!state.weakOnly; applyFilters();};
  $("dueOnlyBtn").onclick=()=>{state.dueOnly=!state.dueOnly; applyFilters();};
  $("resetFilterBtn").onclick=()=>{state.favoriteOnly=false;state.weakOnly=false;state.dueOnly=false;state.shuffle=false;$("typeFilter").value="";$("categoryFilter").value="";$("searchBox").value="";applyFilters();};
  $("card").onclick=flip; $("flipBtn").onclick=flip; $("nextBtn").onclick=next; $("prevBtn").onclick=prev;
  $("speakFrontBtn").onclick=()=>{const c=getCurrent(); if(c)speak(frontText(c),langForText(frontText(c)));};
  $("speakBackBtn").onclick=()=>{const c=getCurrent(); if(c)speak(backText(c),langForText(backText(c)));};
  $("showSentenceBtn").onclick=()=>{state.showSentence=!state.showSentence; renderCard(); save();};
  $("hideSentenceBtn").onclick=()=>{state.showSentence=false; renderCard(); save();};
  $("speakSentenceEnBtn").onclick=()=>{const c=getCurrent(); if(c)speak(c.sentence_en||c.chunk_en,"en-US");};
  $("speakSentenceJaBtn").onclick=()=>{const c=getCurrent(); if(c)speak(c.sentence_ja||c.chunk_ja,"ja-JP");};
  $("favBtn").onclick=()=>updateCardFlag("favorite");
  $("weakBtn").onclick=()=>updateCardFlag("weak");
  $("okBtn").onclick=()=>gradeCard("good");
  $("againBtn").onclick=()=>gradeCard("again");
  $("hardBtn").onclick=()=>gradeCard("hard");
  $("goodBtn").onclick=()=>gradeCard("good");
  $("easyBtn").onclick=()=>gradeCard("easy");
  $("slideshowStartBtn").onclick=startSlideshow;
  $("slideshowPauseBtn").onclick=pauseSlideshow;
  $("slideshowStopBtn").onclick=stopSlideshow;
  $("themeBtn").onclick=()=>{state.dark=!state.dark;document.body.classList.toggle("dark",state.dark);save();};
  $("clearAllBtn").onclick=()=>{if(confirm("全データを削除しますか？")){localStorage.removeItem(STORAGE_KEY);location.reload();}};
  $("clearHistoryBtn").onclick=()=>{if(confirm("履歴だけ削除しますか？")){state.history=[];save();renderStats();}};
  $("exportBtn").onclick=()=>{const blob=new Blob([JSON.stringify(state,null,2)],{type:"application/json"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="chunk_flashcard_backup_v5.json";a.click();};
  $("importBackup").addEventListener("change",async e=>{const f=e.target.files[0];if(!f)return;try{const data=JSON.parse(await f.text());state={...state,...data};save();renderAll();alert("読み込みました。");}catch(err){alert("読み込めませんでした。");}});
  let sx=0; $("card").addEventListener("touchstart",e=>sx=e.touches[0].clientX);
  $("card").addEventListener("touchend",e=>{const dx=e.changedTouches[0].clientX-sx;if(Math.abs(dx)>50){dx<0?next():prev();}});
}
if("serviceWorker" in navigator){window.addEventListener("load",()=>navigator.serviceWorker.register("./service-worker.js").catch(()=>{}));}
renderTabs(); load(); initEvents(); renderAll();
