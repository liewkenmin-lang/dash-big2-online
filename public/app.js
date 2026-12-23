
const socket = io();
const $ = id => document.getElementById(id);
let selected = new Set(), myHand = [], roomCode = "", myId = "";
const suits = ["♦","♣","♥","♠"];
const ranks = ["3","4","5","6","7","8","9","10","J","Q","K","A","2"];
function toast(t){$("toast").textContent=t}
function cardName(c){return c.r+suits[c.s]}
function drawCard(c,clickable=false){
 const d=document.createElement("div");
 d.className="card "+([0,2].includes(c.s)?"red":"");
 d.textContent=cardName(c);
 if(clickable){if(selected.has(c.id))d.classList.add("selected");d.onclick=()=>{selected.has(c.id)?selected.delete(c.id):selected.add(c.id);renderHand()}}
 return d;
}
function renderHand(){
 $("hand").innerHTML="";
 myHand.forEach(c=>$("hand").appendChild(drawCard(c,true)));
 $("count").textContent=`(${myHand.length}张)`;
}
function enterRoom(data){
 roomCode=data.code;myId=socket.id;
 $("lobby").hidden=true;$("game").hidden=false;$("room").textContent=roomCode;
 renderState(data);
}
function renderState(data){
 if(data.players){
 $("players").innerHTML="";
 data.players.forEach((p,i)=>{
 const d=document.createElement("div");d.textContent=(p.name||"玩家")+(p.id===socket.id?"（你）":"")+(p.id===data.turn?" 🎯":"");
 if(p.id===data.turn)d.className="active";
 $("players").appendChild(d);
 });
 }
 if(data.hands&&data.hands[socket.id]){myHand=data.hands[socket.id];renderHand()}
 $("status").textContent=data.message||"等待出牌";
 $("trick").innerHTML="";
 (data.lastPlay||[]).forEach(c=>$("trick").appendChild(drawCard(c)));
 $("history").textContent=data.lastPlayer?"上一位出牌："+data.lastPlayer:"";
}
$("create").onclick=()=>socket.emit("createRoom",{name:$("name").value||"玩家"},r=>r.ok?enterRoom(r):toast(r.error));
$("join").onclick=()=>socket.emit("joinRoom",{code:$("code").value,name:$("name").value||"玩家"},r=>r.ok?enterRoom(r):toast(r.error));
$("play").onclick=()=>{const cards=myHand.filter(c=>selected.has(c.id));if(!cards.length)return toast("请先选择牌");socket.emit("play",{code:roomCode,cards},r=>{if(!r.ok)toast(r.error);else selected.clear()})};
$("pass").onclick=()=>socket.emit("pass",{code:roomCode},r=>{if(!r.ok)toast(r.error)});
$("copy").onclick=()=>navigator.clipboard.writeText(location.href.split("?")[0]+"?room="+roomCode).then(()=>toast("邀请链接已复制"));
socket.on("connect",()=>{myId=socket.id;const code=new URLSearchParams(location.search).get("room");if(code){$("code").value=code;toast("输入昵称后点击加入房间")}});
socket.on("state",renderState);
socket.on("errorMessage",toast);
