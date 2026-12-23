const socket=io();const $=id=>document.getElementById(id);let selected=new Set(),myHand=[],roomCode='';
const suits={D:'♦',C:'♣',H:'♥',S:'♠'};
function toast(t){$('toast').textContent=t;}
function cardText(c){return `${c.r}${suits[c.s]||c.s}`;}
function drawCard(c,clickable=false){const d=document.createElement('div');d.className='card '+(['D','H'].includes(c.s)?'red':'');d.textContent=cardText(c);if(clickable){if(selected.has(c.id))d.classList.add('selected');d.onclick=()=>{selected.has(c.id)?selected.delete(c.id):selected.add(c.id);renderHand();};}return d;}
function renderHand(){$('hand').innerHTML='';myHand.forEach(c=>$('hand').appendChild(drawCard(c,true)));$('count').textContent=`(${myHand.length}张)`;}
function renderState(data){if(data.players){$('players').innerHTML='';data.players.forEach((p,i)=>{if(!p)return;const d=document.createElement('div');d.textContent=`${p.name}${p.isBot?'（电脑）':''}${p.seat===data.turn?' 🎯':''} · ${p.count}张`;if(p.seat===data.turn)d.className='active';$('players').appendChild(d);});}$('status').textContent=data.message||'等待玩家';$('trick').innerHTML='';if(data.current&&data.current.cards){data.current.cards.forEach(id=>{const m=id.match(/^(10|[3-9JQKA2])([DCHS])$/);if(m)$('trick').appendChild(drawCard({r:m[1],s:m[2]}));});}$('history').textContent=(data.history||[]).join('　|　');if(data.winner)toast(`${data.winner} 获胜！`);}
function enterRoom(data){roomCode=data.code;$('lobby').hidden=true;$('game').hidden=false;$('room').textContent=roomCode;toast(`已进入房间 ${roomCode}`);}
$('create').onclick=()=>{socket.emit('createRoom',{name:$('name').value||'玩家'},r=>{if(r&&r.ok)enterRoom(r);else toast(r?.error||'创建房间失败');});};
$('join').onclick=()=>{socket.emit('joinRoom',{code:$('code').value.trim(),name:$('name').value||'玩家'},r=>{if(r&&r.ok)enterRoom(r);else toast(r?.error||'加入房间失败');});};
$('play').onclick=()=>{const ids=myHand.filter(c=>selected.has(c.id)).map(c=>c.id);if(!ids.length)return toast('请先选择扑克牌');socket.emit('play',ids,r=>{if(!r?.ok)toast(r?.error||'出牌失败');else selected.clear();});};
$('pass').onclick=()=>socket.emit('pass',{},r=>{if(!r?.ok)toast(r?.error||'不能过牌');});
$('copy').onclick=()=>{const url=`${location.origin}?room=${roomCode}`;if(navigator.clipboard?.writeText)navigator.clipboard.writeText(url).then(()=>toast('邀请链接已复制')).catch(()=>toast(`房间号码：${roomCode}`));else toast(`房间号码：${roomCode}`);};
socket.on('connect',()=>{const code=new URLSearchParams(location.search).get('room');if(code)$('code').value=code;});
socket.on('hand',hand=>{myHand=hand||[];selected.clear();renderHand();});socket.on('state',renderState);socket.on('errorMessage',toast);socket.on('connect_error',()=>toast('连接服务器失败，请刷新网页再试'));
