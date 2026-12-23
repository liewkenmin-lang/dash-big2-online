
const socket = io();
const $ = id => document.getElementById(id);

let selected = new Set();
let myHand = [];
let roomCode = '';
let currentState = null;
let language = 'zh';

const suits = { D: '♦', C: '♣', H: '♥', S: '♠' };

const words = {
  zh: {
    subtitle: '马来西亚锄大地 · 四人私人房间',
    lobbyTitle: '开始游戏',
    name: '输入昵称',
    create: '创建房间',
    code: '4位房间号码',
    join: '加入房间',
    lobbyHint: '至少2位真人，最多4位真人；电脑自动补足4人。',
    room: '房间：',
    copy: '复制邀请链接',
    waitingTitle: '房间玩家',
    hand: '你的手牌',
    play: '出牌',
    pass: '过牌',
    start: '开始游戏',
    waiting: '等待玩家',
    startHint: '房主可以等待朋友加入，再开始游戏。',
    human: '真人',
    bot: '电脑',
    waitingSeat: '等待加入',
    selected: '请先选择扑克牌',
    copied: '邀请链接已复制',
    win: '获胜！',
    connected: '已进入房间',
    connectionError: '连接服务器失败，请刷新网页再试',
    createError: '创建房间失败',
    joinError: '加入房间失败',
    playError: '出牌失败',
    passError: '不能过牌'
  },
  en: {
    subtitle: 'Malaysian Big 2 · Private Room',
    lobbyTitle: 'Start Game',
    name: 'Enter nickname',
    create: 'Create Room',
    code: '4-digit room code',
    join: 'Join Room',
    lobbyHint: 'Minimum 2 human players, maximum 4. Bots fill the remaining seats.',
    room: 'Room: ',
    copy: 'Copy Invite Link',
    waitingTitle: 'Room Players',
    hand: 'Your Hand',
    play: 'Play',
    pass: 'Pass',
    start: 'Start Game',
    waiting: 'Waiting for players',
    startHint: 'The host can wait for friends before starting.',
    human: 'Humans',
    bot: 'Bots',
    waitingSeat: 'Waiting',
    selected: 'Please select cards first',
    copied: 'Invite link copied',
    win: ' wins!',
    connected: 'Joined room',
    connectionError: 'Server connection failed. Please refresh.',
    createError: 'Failed to create room',
    joinError: 'Failed to join room',
    playError: 'Failed to play cards',
    passError: 'Cannot pass'
  }
};

function t(key) {
  return words[language][key] || key;
}

function toast(message) {
  $('toast').textContent = message;
}

function applyLanguage() {
  $('subtitle').textContent = t('subtitle');
  $('lobbyTitle').textContent = t('lobbyTitle');
  $('name').placeholder = t('name');
  $('create').textContent = t('create');
  $('code').placeholder = t('code');
  $('join').textContent = t('join');
  $('lobbyHint').textContent = t('lobbyHint');
  $('roomLabel').textContent = t('room');
  $('copy').textContent = t('copy');
  $('waitingTitle').textContent = t('waitingTitle');
  $('handLabel').textContent = t('hand');
  $('play').textContent = t('play');
  $('pass').textContent = t('pass');
  $('startGame').textContent = t('start');
  $('startHint').textContent = t('startHint');
  $('language').textContent = language === 'zh' ? 'English' : '中文';

  if (currentState) renderState(currentState);
}

$('language').onclick = () => {
  language = language === 'zh' ? 'en' : 'zh';
  applyLanguage();
};

function cardText(card) {
  return `${card.r}${suits[card.s] || card.s}`;
}

function drawCard(card, clickable = false) {
  const div = document.createElement('div');
  div.className = 'card ' + (['D', 'H'].includes(card.s) ? 'red' : '');
  div.textContent = cardText(card);

  if (clickable) {
    if (selected.has(card.id)) div.classList.add('selected');

    div.onclick = () => {
      selected.has(card.id)
        ? selected.delete(card.id)
        : selected.add(card.id);

      renderHand();
    };
  }

  return div;
}

function renderHand() {
  $('hand').innerHTML = '';

  myHand.forEach(card => {
    $('hand').appendChild(drawCard(card, true));
  });

  $('count').textContent = `(${myHand.length})`;
}

function renderState(data) {
  currentState = data;

  const players = data.players || [];
  const humans = data.humanCount ?? players.filter(p => p && !p.isBot).length;
  const bots = players.filter(p => p && p.isBot).length;

  $('playerCount').textContent =
    `${t('human')} ${humans}/4 · ${t('bot')} ${bots}/4`;

  $('players').innerHTML = '';

  for (let i = 0; i < 4; i++) {
    const player = players[i];
    const div = document.createElement('div');

    if (!player) {
      div.textContent = `${i + 1}. ${t('waitingSeat')}`;
    } else {
      const seat = player.seat ?? i;
      const isTurn = seat === data.turn;

      div.textContent =
        `${player.name}${player.isBot ? ' 🤖' : ''} · ${player.count ?? 13}`;

      if (isTurn) div.className = 'active';
    }

    $('players').appendChild(div);
  }

  const isHost = data.host && data.host === socket.id;
  const started = !!data.started;

  $('startGame').hidden = started || !isHost;
  $('startHint').hidden = started || !isHost;

  if (humans < 2 && !started && isHost) {
    $('startHint').textContent =
      language === 'zh'
        ? '至少需要2位真人玩家才能开始。'
        : 'At least 2 human players are required.';
  } else {
    $('startHint').textContent = t('startHint');
  }

  $('status').textContent = translateMessage(data.message || t('waiting'));

  $('trick').innerHTML = '';

  if (data.current && data.current.cards) {
    data.current.cards.forEach(id => {
      const match = id.match(/^(10|[3-9JQKA2])([DCHS])$/);

      if (match) {
        $('trick').appendChild(
          drawCard({ r: match[1], s: match[2] })
        );
      }
    });
  }

  $('history').textContent = (data.history || []).join('　|　');

  if (data.winner) {
    toast(`${data.winner}${t('win')}`);
  }
}

function translateMessage(message) {
  if (language === 'zh') return message;

  const translations = {
    '等待玩家': 'Waiting for players',
    '等待开始': 'Waiting to start',
    '你的回合': 'Your turn',
    '请出牌': 'Please play',
    '游戏开始': 'Game started'
  };

  return translations[message] || message;
}

function enterRoom(data) {
  roomCode = data.code;

  $('lobby').hidden = true;
  $('game').hidden = false;
  $('room').textContent = roomCode;

  toast(`${t('connected')} ${roomCode}`);
}

$('create').onclick = () => {
  socket.emit(
    'createRoom',
    { name: $('name').value || '玩家' },
    result => {
      if (result && result.ok) {
        enterRoom(result);
      } else {
        toast(result?.error || t('createError'));
      }
    }
  );
};

$('join').onclick = () => {
  socket.emit(
    'joinRoom',
    {
      code: $('code').value.trim(),
      name: $('name').value || '玩家'
    },
    result => {
      if (result && result.ok) {
        enterRoom(result);
      } else {
        toast(result?.error || t('joinError'));
      }
    }
  );
};

$('startGame').onclick = () => {
  $('startGame').disabled = true;

  socket.emit('startGame', {}, result => {
    $('startGame').disabled = false;

    if (!result?.ok) {
      toast(result?.error || '无法开始游戏');
    }
  });
};

$('play').onclick = () => {
  const ids = myHand
    .filter(card => selected.has(card.id))
    .map(card => card.id);

  if (!ids.length) return toast(t('selected'));

  socket.emit('play', ids, result => {
    if (!result?.ok) {
      toast(result?.error || t('playError'));
    } else {
      selected.clear();
    }
  });
};

$('pass').onclick = () => {
  socket.emit('pass', {}, result => {
    if (!result?.ok) {
      toast(result?.error || t('passError'));
    }
  });
};

$('copy').onclick = () => {
  const url = `${location.origin}?room=${roomCode}`;

  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(url)
      .then(() => toast(t('copied')))
      .catch(() => toast(`房间号码：${roomCode}`));
  } else {
    toast(`房间号码：${roomCode}`);
  }
};

socket.on('connect', () => {
  const code = new URLSearchParams(location.search).get('room');

  if (code) $('code').value = code;
});

socket.on('hand', hand => {
  myHand = hand || [];
  selected.clear();
  renderHand();
});

socket.on('state', renderState);
socket.on('errorMessage', toast);

socket.on('connect_error', () => {
  toast(t('connectionError'));
});

applyLanguage();
