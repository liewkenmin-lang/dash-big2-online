const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const crypto = require('crypto');
const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.static('public'));
app.get('/health', (_, res) => res.json({ ok: true }));
const suits = ['D','C','H','S'];
const ranks = ['3','4','5','6','7','8','9','10','J','Q','K','A','2'];
const rv = r => ranks.indexOf(r), sv = s => suits.indexOf(s), cv = c => rv(c.r)*4+sv(c.s);
const deck = () => suits.flatMap(s => ranks.map(r => ({r,s,id:r+s})));
function shuffle(a){ for(let i=a.length-1;i>0;i--){const j=crypto.randomInt(i+1);[a[i],a[j]]=[a[j],a[i]];} return a; }
function classify(cs){
 if(cs.length===1)return {type:1,score:[cv(cs[0])],label:'单张'};
 if(cs.length===2&&cs[0].r===cs[1].r)return {type:2,score:[rv(cs[0].r),Math.max(...cs.map(c=>sv(c.s)))],label:'对子'};
 if(cs.length===3&&cs.every(c=>c.r===cs[0].r))return {type:3,score:[rv(cs[0].r)],label:'三条'};
 if(cs.length!==5)return null;
 const cnt={};cs.forEach(c=>cnt[c.r]=(cnt[c.r]||0)+1);
 const g=Object.entries(cnt).sort((a,b)=>b[1]-a[1]||rv(b[0])-rv(a[0]));
 const flush=cs.every(c=>c.s===cs[0].s);const v=[...new Set(cs.map(c=>rv(c.r)))].sort((a,b)=>a-b);
 let straight=v.length===5&&v[4]-v[0]===4;let hi=v[v.length-1];
 if(['A','2','3','4','5'].every(r=>cs.some(c=>c.r===r))){straight=true;hi=2;}
 if(straight&&flush)return {type:8,score:[hi,Math.max(...cs.map(c=>sv(c.s)))],label:'同花顺'};
 if(g[0][1]===4)return {type:7,score:[rv(g[0][0])],label:'铁支'};
 if(g[0][1]===3)return {type:6,score:[rv(g[0][0])],label:'葫芦'};
 if(flush)return {type:5,score:cs.map(cv).sort((a,b)=>b-a),label:'同花'};
 if(straight)return {type:4,score:[hi,Math.max(...cs.map(c=>sv(c.s)))],label:'顺子'};
 return null;
}
function cmp(a,b){for(let i=0;i<Math.max(a.length,b.length);i++){const d=(a[i]||0)-(b[i]||0);if(d)return d;}return 0;}
function beats(x,y){if(!y)return true;if(x.cards.length!==y.cards.length)return false;if(x.combo.type!==y.combo.type)return x.cards.length===5&&x.combo.type>y.combo.type;return cmp(x.combo.score,y.combo.score)>0;}
const rooms=new Map();
function pub(r){return {code:r.code,players:r.players.map((p,i)=>p?{seat:i,name:p.name,count:p.hand.length,isBot:!!p.isBot}:null),started:r.started,turn:r.turn,current:r.current?{seat:r.current.seat,cards:r.current.cards,label:r.current.label}:null,passes:r.passes,history:r.history.slice(-8),message:r.message,winner:r.winner||''};}
function send(r){io.to(r.code).emit('state',pub(r));r.players.forEach(p=>{if(p&&!p.isBot)io.to(p.socket).emit('hand',p.hand);});}
const next=s=>(s+1)%4;
function start(r){const d=shuffle(deck());r.players.forEach((p,i)=>p.hand=d.slice(i*13,i*13+13).sort((a,b)=>cv(a)-cv(b)));r.turn=r.players.findIndex(p=>p.hand.some(c=>c.id==='3D'));r.started=true;r.current=null;r.passes=0;r.history=[];r.message='两位真人玩家 + 两位电脑玩家，持有方块 3 的玩家先出牌';send(r);runBots(r);}
function botTurn(r){if(!r.started)return;const seat=r.turn,p=r.players[seat];if(!p||!p.isBot)return;
 let cards=null;
 if(!r.current&&r.history.length===0){const c=p.hand.find(c=>c.id==='3D');if(c)cards=[c];}
 if(!cards&&!r.current)cards=[p.hand[0]];
 if(cards){const combo=classify(cards);p.hand=p.hand.filter(c=>!cards.some(x=>x.id===c.id));r.current={seat,cards:cards.map(c=>c.id),label:combo.label,combo};r.passes=0;r.history.push(`${p.name}：${cards.map(c=>c.id).join(' ')} (${combo.label})`);r.message=`${p.name}（电脑）出了${combo.label}`;if(!p.hand.length){r.winner=p.name;r.started=false;r.message=`${p.name} 获胜！`;}}
 else {r.passes++;r.history.push(`${p.name} 过牌`);r.message=`${p.name}（电脑）过牌`;if(r.passes===3){r.turn=r.current.seat;r.current=null;r.passes=0;r.message='新一轮开始';}}
 if(r.started&&r.current&&r.passes<3)r.turn=next(r,seat);else if(r.started&&!r.current)r.turn=next(r,seat);
 send(r);if(r.started)runBots(r);
}
function runBots(r){if(!r.started)return;const p=r.players[r.turn];if(p&&p.isBot)setTimeout(()=>{if(r.started&&r.players[r.turn]&&r.players[r.turn].isBot)botTurn(r);},450);}
function socketError(s,msg,cb){if(typeof cb==='function')cb({ok:false,error:msg});s.emit('errorMessage',msg);}
io.on('connection',s=>{
 s.on('createRoom',(data,cb)=>{const name=typeof data==='string'?data:(data&&data.name);let code;do{code=String(crypto.randomInt(1000,10000));}while(rooms.has(code));const r={code,players:[{socket:s.id,name:String(name||'玩家1').slice(0,16),hand:[],isBot:false},null,null,null],started:false,turn:0,current:null,passes:0,history:[],message:'等待第二位真人玩家加入'};rooms.set(code,r);s.join(code);s.data={code,seat:0};if(typeof cb==='function')cb({ok:true,code});s.emit('joined',{code,seat:0});io.to(code).emit('state',pub(r));});
 s.on('joinRoom',(data,cb)=>{const code=String(data?.code||'').trim();const r=rooms.get(code);if(!r)return socketError(s,'房间号码不存在',cb);if(r.started)return socketError(s,'游戏已经开始',cb);const seat=r.players.findIndex(x=>!x);if(seat<0)return socketError(s,'房间已满',cb);r.players[seat]={socket:s.id,name:String(data?.name||`玩家${seat+1}`).slice(0,16),hand:[],isBot:false};s.join(code);s.data={code,seat};if(typeof cb==='function')cb({ok:true,code,seat});s.emit('joined',{code,seat});for(let i=0;i<4;i++)if(!r.players[i])r.players[i]={socket:null,name:`电脑${i+1}`,hand:[],isBot:true};start(r);});
 s.on('play',(data,cb)=>{const r=rooms.get(s.data.code);if(!r||!r.started)return socketError(s,'游戏尚未开始',cb);const seat=s.data.seat;if(r.turn!==seat)return socketError(s,'还没轮到你',cb);const ids=Array.isArray(data)?data:data?.cards;const p=r.players[seat];if(!Array.isArray(ids)||ids.length<1||ids.length>5||new Set(ids).size!==ids.length||!ids.every(id=>p.hand.some(c=>c.id===id)))return socketError(s,'选牌无效',cb);const cards=ids.map(id=>p.hand.find(c=>c.id===id));const combo=classify(cards);if(!combo)return socketError(s,'牌型不正确',cb);if(!r.current&&r.history.length===0&&!ids.includes('3D'))return socketError(s,'第一手必须包含方块 3',cb);const candidate={cards,combo};if(!beats(candidate,r.current))return socketError(s,'必须出更大的同张数牌型',cb);p.hand=p.hand.filter(c=>!ids.includes(c.id));r.current={seat,cards:ids,label:combo.label,combo};r.passes=0;r.history.push(`${p.name}：${ids.join(' ')} (${combo.label})`);if(!p.hand.length){r.winner=p.name;r.started=false;r.message=`${p.name} 获胜！`;}else{r.turn=next(seat);r.message=`${p.name} 出了 ${combo.label}`;}if(typeof cb==='function')cb({ok:true});send(r);runBots(r);});
 s.on('pass',(data,cb)=>{const r=rooms.get(s.data.code);if(!r||!r.started)return socketError(s,'游戏尚未开始',cb);const seat=s.data.seat;if(r.turn!==seat)return socketError(s,'还没轮到你',cb);if(!r.current)return socketError(s,'新一轮不能过牌',cb);r.passes++;r.history.push(`${r.players[seat].name} 过牌`);if(r.passes===3){r.turn=r.current.seat;r.current=null;r.passes=0;r.message='新一轮开始';}else{r.turn=next(seat);r.message=`${r.players[seat].name} 过牌`;}if(typeof cb==='function')cb({ok:true});send(r);runBots(r);});
 s.on('disconnect',()=>{const r=rooms.get(s.data.code);if(r&&!r.started){r.message='有玩家断线';io.to(r.code).emit('state',pub(r));}});
});
server.listen(process.env.PORT||3000,'0.0.0.0',()=>console.log('DASH BIG 2 ready'));
