import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

// Firebase connection bootstrap. Cloud data sync will be added after access rules are configured.
const firebaseApp = initializeApp(firebaseConfig);
const firebaseAuth = getAuth(firebaseApp);
const firestore = getFirestore(firebaseApp);
const syncStatus = document.getElementById("sync-status");
syncStatus.textContent = "Firebase認証中...";
signInAnonymously(firebaseAuth)
  .then(() => { syncStatus.textContent = "Firebase認証済（クラウド同期は次段階）"; })
  .catch(error => {
    console.error("Firebase authentication failed:", error);
    syncStatus.textContent = "Firebase接続エラー: " + (error.code || "unknown");
  });

const STORAGE_KEY = "majancloud-prototype-v1";
const defaultState = {
  roomName: "MAJAN ROOM",
  fee4: 300,
  fee3: 300,
  chipsEnabled: true,
  members: [],
  games: [],
  session: { active: false, startedAt: null, endedAt: null },
  nextGameNumber: 1
};
let state = loadState();
let pendingGame = null;
let activeNumberInput = null;

const $ = (id) => document.getElementById(id);
const money = (n) => (n > 0 ? "+" : "") + Number(n || 0).toLocaleString("ja-JP");
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function loadState(){ try { return {...defaultState, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}")}; } catch { return structuredClone(defaultState); } }
function saveState(){ localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); renderAll(); }
function numericValue(value){ return /^-?\d+$/.test(String(value).trim()) ? Number(value) : null; }
function showView(name){
  document.querySelectorAll(".view").forEach(v=>v.classList.toggle("active",v.id===name+"-view"));
  document.querySelectorAll(".nav-item").forEach(v=>v.classList.toggle("active",v.dataset.view===name));
  window.scrollTo({top:0,behavior:"smooth"});
}
document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>showView(b.dataset.view)));

// Mobile-friendly on-screen numeric keypad
const numberPad = $("number-pad");
document.addEventListener("focusin", e => {
  if (e.target.matches(".keypad-input")) {
    activeNumberInput = e.target;
    numberPad.hidden = false;
    numberPad.querySelectorAll("[data-key]").forEach(b => b.classList.toggle("selected", false));
  }
});
numberPad.addEventListener("pointerdown", e => e.preventDefault());
numberPad.addEventListener("click", e => {
  const key = e.target.closest("[data-key]")?.dataset.key;
  if (!key || !activeNumberInput) return;
  let value = activeNumberInput.value;
  if (key === "close") { numberPad.hidden = true; activeNumberInput = null; return; }
  if (key === "clear") value = "";
  else if (key === "back") value = value.slice(0, -1);
  else if (key === "-") value = value.startsWith("-") ? value.slice(1) : "-" + value;
  else if (/^\d$/.test(key)) value += key;
  activeNumberInput.value = value;
  activeNumberInput.dispatchEvent(new Event("input", { bubbles: true }));
});
$("open-entry").addEventListener("click",()=>{prepareEntry();showView("entry");});
$("session-action").addEventListener("click",()=>{
  if(!state.session.active){
    state.session={active:true,startedAt:new Date().toISOString(),endedAt:null};
  } else {
    if(!confirm("開催を終了しますか？")) return;
    state.session.active=false;state.session.endedAt=new Date().toISOString();
  }
  saveState();
});
$("settings-button").addEventListener("click",()=>{
  $("setting-room-name").value=state.roomName;
  $("setting-fee-4").value=state.fee4;
  $("setting-fee-3").value=state.fee3;
  $("setting-chips").checked=state.chipsEnabled;
  $("settings-dialog").showModal();
});
$("settings-form").addEventListener("submit",e=>{
  e.preventDefault();
  state.roomName=$("setting-room-name").value.trim()||"MAJAN ROOM";
  state.fee4=Math.max(0,Number($("setting-fee-4").value)||0);
  state.fee3=Math.max(0,Number($("setting-fee-3").value)||0);
  state.chipsEnabled=$("setting-chips").checked;
  $("settings-dialog").close();saveState();
});
$("add-member-form").addEventListener("submit",e=>{
  e.preventDefault();const name=$("new-member-name").value.trim();
  if(!name)return;
  if(state.members.some(m=>m.name===name)){alert("同じ名前のメンバーが登録されています。別の名前にしてください。");return;}
  state.members.push({id:crypto.randomUUID(),name,active:true,createdAt:new Date().toISOString()});
  $("new-member-name").value="";saveState();prepareEntry();
});
$("members-list").addEventListener("click",e=>{
  const id=e.target.closest("[data-remove]")?.dataset.remove;if(!id)return;
  const member=state.members.find(m=>m.id===id);if(!member)return;
  if(!confirm("このメンバーを退会扱いにしますか？過去の成績は保持されます。"))return;
  member.active=false;saveState();
});
$("game-type").addEventListener("change",prepareEntry);
$("clear-entry").addEventListener("click",prepareEntry);
$("player-inputs").addEventListener("change",updateEntry);
$("player-inputs").addEventListener("input",updateEntry);
$("settlement-inputs").addEventListener("input",updateEntry);
$("save-game").addEventListener("click",openConfirmation);
$("confirm-save").addEventListener("click",e=>{
  if(!pendingGame)return;
  e.preventDefault();
  state.games.push(pendingGame);state.nextGameNumber++;
  pendingGame=null;$("confirm-dialog").close();prepareEntry();saveState();showView("history");
});
$("ranking-period").addEventListener("change",renderRanking);
$("ranking-type").addEventListener("change",renderRanking);

function prepareEntry(){
  const count=Number($("game-type").value);
  const active=state.members.filter(m=>m.active);
  const previous=state.games.length?state.games[state.games.length-1].players.map(p=>p.memberId):[];
  const chosen=Array.from({length:count},(_,i)=>active.find(m=>m.id===previous[i])||active[i]||null);
  $("player-inputs").innerHTML=Array.from({length:count},(_,i)=>`
    <div class="player-row" data-index="${i}">
      <select aria-label="プレイヤー ${i+1}" class="member-select"><option value="">メンバーを選択</option>${active.map(m=>`<option value="${m.id}" ${chosen[i]?.id===m.id?"selected":""}>${esc(m.name)}</option>`).join("")}</select>
      <input class="score-input keypad-input" type="text" inputmode="none" autocomplete="off" readonly placeholder="スコア" aria-label="スコア（数字パッドで入力）">
      <span class="rank-tag">順位 --</span>
    </div>`).join("");
  $("settlement-inputs").innerHTML=chosen.map((m,i)=>`
    <div class="settlement-person" data-index="${i}">
      <strong class="settlement-name">${m?esc(m.name):"プレイヤー "+(i+1)}</strong>
      ${state.chipsEnabled?'<label>チップ収支</label><input class="chip-input keypad-input" type="text" inputmode="none" autocomplete="off" readonly placeholder="0" aria-label="チップ収支（数字パッドで入力）">':""}
      <label>役満祝儀収支</label><input class="yakuman-input keypad-input" type="text" inputmode="none" autocomplete="off" readonly placeholder="0" aria-label="役満祝儀収支（数字パッドで入力）">
    </div>`).join("");
  updateEntry();
}
function readPlayers(){
  return [...$("player-inputs").querySelectorAll(".player-row")].map((row,i)=>{
    const memberId=row.querySelector(".member-select").value;
    const member=state.members.find(m=>m.id===memberId);
    const scoreValue=row.querySelector(".score-input").value;
    const settle=$("settlement-inputs").querySelector(`[data-index="${i}"]`);
    return {memberId,name:member?.name||"",score:numericValue(scoreValue),chip:numericValue(settle?.querySelector(".chip-input")?.value||"0")??0,yakuman:numericValue(settle?.querySelector(".yakuman-input")?.value||"0")??0};
  });
}
function updateEntry(){
  const players=readPlayers(),count=players.length;
  const total=players.reduce((s,p)=>s+(p.score??0),0);
  $("score-total").textContent=money(total);
  const complete=players.every(p=>p.memberId&&p.score!==null);
  const chipTotal=players.reduce((s,p)=>s+p.chip,0),yakumanTotal=players.reduce((s,p)=>s+p.yakuman,0);
  const valid=complete&&total===0&&new Set(players.map(p=>p.memberId)).size===count&&chipTotal===0&&yakumanTotal===0;
  const status=$("score-check");
  status.textContent=!complete?"参加者とスコアを入力":total!==0?"合計を0にしてください":chipTotal!==0?"チップ収支の合計が0ではありません":yakumanTotal!==0?"役満祝儀の合計が0ではありません":"入力内容OK";
  status.className="check-state "+(valid?"ok":"error");
  const ranked=[...players].filter(p=>p.score!==null).sort((a,b)=>b.score-a.score);
  document.querySelectorAll(".player-row").forEach(row=>{
    const p=players[Number(row.dataset.index)];
    const rank=ranked.findIndex(x=>x.score===p.score)+1;
    row.querySelector(".rank-tag").textContent=p.score===null?"順位 --":`順位 ${rank}`;
  });
  document.querySelectorAll(".settlement-person").forEach((el,i)=>{el.querySelector(".settlement-name").textContent=players[i].name||"プレイヤー "+(i+1);});
  $("save-game").disabled=!valid;
}
function buildGame(){
  const players=readPlayers(),count=players.length,type=count;
  const sorted=[...players].sort((a,b)=>b.score-a.score);
  const fee=type===4?state.fee4:state.fee3;
  players.forEach(p=>{
    p.rank=sorted.findIndex(x=>x.score===p.score)+1;
    p.fee=(type===4?(p.rank===1||p.rank===4):(p.rank===1||p.rank===3))?-fee:0;
    p.final=p.score+p.fee+p.chip+p.yakuman;
  });
  return {id:crypto.randomUUID(),number:state.nextGameNumber,type,players,createdAt:new Date().toISOString(),sessionStartedAt:state.session.startedAt};
}
function openConfirmation(){
  pendingGame=buildGame();
  $("confirm-content").innerHTML=pendingGame.players.map(p=>`<div class="confirm-line"><strong>${esc(p.name)}　${p.rank}位</strong><span>スコア ${money(p.score)} / 最終収支 <b class="confirm-total">${money(p.final)}</b></span></div>`).join("")+`<p class="fee-note">場代は順位に応じて自動計算しています。4人打ちは1位・4位、3人打ちは1位・3位が支払います。</p>`;
  $("confirm-dialog").showModal();
}
function getStats(period="all",type="all"){
  const games=state.games.filter(g=>type==="all"||String(g.type)===type);
  const byMember=new Map();
  games.forEach(g=>g.players.forEach(p=>{
    if(!byMember.has(p.memberId))byMember.set(p.memberId,{id:p.memberId,name:p.name,entries:[]});
    byMember.get(p.memberId).entries.push({game:g,player:p});
  }));
  const stats=[];
  byMember.forEach(member=>{
    const entries=period==="50"?member.entries.slice(-50):member.entries;
    if(!entries.length)return;
    const s={id:member.id,name:member.name,games:entries.length,score:0,final:0,places:[0,0,0,0]};
    entries.forEach(({player:p})=>{s.score+=p.score;s.final+=p.final;s.places[p.rank-1]++;});
    stats.push(s);
  });
  return stats.sort((a,b)=>b.final-a.final);
}
function renderRanking(){
  const period=$("ranking-period").value,type=$("ranking-type").value;
  const stats=getStats(period,type);
  $("ranking-list").innerHTML=stats.length?stats.map((s,i)=>`<div class="ranking-item"><span class="ranking-place">${i+1}</span><div class="ranking-details"><strong>${esc(s.name)}</strong><small>${s.games}局参加 · 合計スコア ${money(s.score)}</small></div><span class="ranking-total">${money(s.final)}</span></div>`).join(""):'<div class="empty-state">対象の対局データがありません。</div>';
}
function renderAll(){
  $("room-title").textContent=state.roomName;$("member-count").textContent=state.members.filter(m=>m.active).length;
  $("session-status").textContent=state.session.active?"開催中":"開催前";
  $("session-action").textContent=state.session.active?"対局終了":"対局開始";
  $("top-ranking").innerHTML=(()=>{const top=getStats("all","all").slice(0,3);return top.length?top.map((s,i)=>`<div class="rank-card ${i===0?"first":""}"><div class="rank-number">0${i+1}</div><div class="rank-name">${esc(s.name)}</div><div class="rank-value">${money(s.final)}</div><div class="rank-caption">${s.games} GAMES</div></div>`).join(""):'<div class="empty-state" style="grid-column:1/-1">メンバーと対局結果を登録するとランキングが表示されます。</div>';})();
  const latest=[...state.games].reverse().slice(0,50);
  $("latest-games").innerHTML=latest.length?latest.slice(0,8).map(gameItem).join(""):'<div class="empty-state">まだ対局履歴がありません。</div>';
  $("history-list").innerHTML=latest.length?latest.map(gameItem).join(""):'<div class="empty-state">まだ対局履歴がありません。</div>';
  $("members-list").innerHTML=state.members.length?state.members.map(m=>`<div class="member-item"><div><strong>${esc(m.name)}</strong><small>${m.active?"参加中":"退会済み"}</small></div>${m.active?'<button class="remove-member" data-remove="'+m.id+'">退会</button>':'<span class="rank-caption">成績保持</span>'}</div>`).join(""):'<div class="empty-state">メンバーを追加してください。</div>';
  renderRanking();
}
function gameItem(g){
  const top=[...g.players].sort((a,b)=>a.rank-b.rank).map(p=>p.name+" "+p.rank+"位").join(" / ");
  const date=new Date(g.createdAt).toLocaleString("ja-JP",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"});
  return `<div class="game-item"><div class="game-main"><div class="game-title">第${g.number}局　${g.type}人打ち</div><div class="game-meta">${esc(top)} · ${date}</div></div><div class="game-score">${g.players.length}人</div></div>`;
}
renderAll();prepareEntry();
