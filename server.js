const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const crypto = require('crypto');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

app.get('/health', (_, res) => res.json({ ok: true }));

const suits = ['D', 'C', 'H', 'S'];
const ranks = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];

const rv = r => ranks.indexOf(r);
const sv = s => suits.indexOf(s);
const cv = c => rv(c.r) * 4 + sv(c.s);

const deck = () => suits.flatMap(s => ranks.map(r => ({ r, s, id: r + s })));

function shuffle(a) {
    for (let i = a.length - 1; i; i--) {
        let j = crypto.randomInt(i + 1);
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

function classify(cs) {
    if (cs.length === 1)
        return { type: 1, score: [cv(cs[0])], label: '单张' };

    if (cs.length === 2 && cs[0].r === cs[1].r)
        return {
            type: 2,
            score: [rv(cs[0].r), Math.max(...cs.map(c => sv(c.s)))],
            label: '对子'
        };

    if (cs.length === 3 && cs.every(c => c.r === cs[0].r))
        return { type: 3, score: [rv(cs[0].r)], label: '三条' };

    if (cs.length !== 5) return null;

    let cnt = {};
    cs.forEach(c => cnt[c.r] = (cnt[c.r] || 0) + 1);

    let g = Object.entries(cnt).sort(
        (a, b) => b[1] - a[1] || rv(b[0]) - rv(a[0])
    );

    let flush = cs.every(c => c.s === cs[0].s);
    let v = [...new Set(cs.map(c => rv(c.r)))].sort((a, b) => a - b);
    let straight = v.length === 5 && v[4] - v[0] === 4;
    let hi = v[v.length - 1];

    if (['A', '2', '3', '4', '5'].every(r => cs.some(c => c.r === r))) {
        straight = true;
        hi = 2;
    }

    if (straight && flush)
        return {
            type: 8,
            score: [hi, Math.max(...cs.map(c => sv(c.s)))],
            label: '同花顺'
        };

    if (g[0][1] === 4)
        return { type: 7, score: [rv(g[0][0])], label: '铁支' };

    if (g[0][1] === 3)
        return { type: 6, score: [rv(g[0][0])], label: '葫芦' };

    if (flush)
        return {
            type: 5,
            score: cs.map(cv).sort((a, b) => b - a),
            label: '同花'
        };

    if (straight)
        return {
            type: 4,
            score: [hi, Math.max(...cs.map(c => sv(c.s)))],
            label: '顺子'
        };

    return null;
}

function cmp(a, b) {
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
        let d = (a[i] || 0) - (b[i] || 0);
        if (d) return d;
    }
    return 0;
}

function beats(x, y) {
    if (!y) return true;
    if (x.cards.length !== y.cards.length) return false;
    if (x.combo.type !== y.combo.type)
        return x.cards.length === 5 && x.combo.type > y.combo.type;
    return cmp(x.combo.score, y.combo.score) > 0;
}

const rooms = new Map();

function pub(r) {
    return {
        code: r.code,
        players: r.players.map((p, i) =>
            p ? { seat: i, name: p.name, count: p.hand.length } : null
        ),
        started: r.started,
        turn: r.turn,
        current: r.current ? {
            seat: r.current.seat,
            cards: r.current.cards,
            label: r.current.label
        } : null,
        passes: r.passes,
        history: r.history.slice(-8),
        message: r.message,
        winner: r.winner || ''
    };
}

function send(r) {
    io.to(r.code).emit('state', pub(r));
    r.players.forEach(p => p && io.to(p.socket).emit('hand', p.hand));
}

function next(r, s) {
    return (s + 1) % 4;
}

function start(r) {
    let d = shuffle(deck());

    r.players.forEach((p, i) => {
        p.hand = d.slice(i * 13, i * 13 + 13).sort((a, b) => cv(a) - cv(b));
    });

    r.turn = r.players.findIndex(p => p.hand.some(c => c.id === '3D'));
    r.started = true;
    r.current = null;
    r.passes = 0;
    r.history = [];
    r.message = '持有方块 3 的玩家先出牌';

    send(r);
}

io.on('connection', s => {

    s.on('createRoom', name => {
        let code;

        do {
            code = String(crypto.randomInt(1000, 10000));
        } while (rooms.has(code));

        s.on('createRoom', ({ name }, callback) => {
    let code;

    do {
        code = String(crypto.randomInt(1000, 10000));
    } while (rooms.has(code));

    let r = {
        code,
        players: [
            { socket: s.id, name: String(name || '玩家1').slice(0, 16), hand: [] },
            null, null, null
        ],
        started: false,
        turn: 0,
        current: null,
        passes: 0,
        history: [],
        message: '等待另外三位玩家加入'
    };

    rooms.set(code, r);
    s.join(code);
    s.data = { code, seat: 0 };

    if (typeof callback === 'function') {
        callback({ ok: true, code });
    }

    io.to(code).emit('state', pub(r));
});

    s.on('joinRoom', ({ code, name }) => {
        let r = rooms.get(String(code));

        if (!r) return s.emit('errorMsg', '房间号码不存在');
        if (r.started) return s.emit('errorMsg', '游戏已经开始');

        let seat = r.players.findIndex(x => !x);

        if (seat < 0) return s.emit('errorMsg', '房间已满');

        r.players[seat] = {
            socket: s.id,
            name: String(name || `玩家${seat + 1}`).slice(0, 16),
            hand: []
        };

        s.join(code);
        s.data = { code, seat };

        s.emit('joined', { code, seat });

        if (r.players.every(Boolean)) {
            start(r);
        } else {
            r.message = `${r.players[seat].name} 已加入`;
            io.to(code).emit('state', pub(r));
        }
    });

    s.on('play', ids => {
        let r = rooms.get(s.data.code);
        if (!r || !r.started) return;

        let seat = s.data.seat;

        if (r.turn !== seat) return s.emit('errorMsg', '还没轮到你');

        let p = r.players[seat];

        if (
            !Array.isArray(ids) ||
            ids.length < 1 ||
            ids.length > 5 ||
            new Set(ids).size !== ids.length ||
            !ids.every(id => p.hand.some(c => c.id === id))
        ) return s.emit('errorMsg', '选牌无效');

        let cards = ids.map(id => p.hand.find(c => c.id === id));
        let combo = classify(cards);

        if (!combo) return s.emit('errorMsg', '牌型不正确');

        if (!r.current && r.history.length === 0 && !ids.includes('3D'))
            return s.emit('errorMsg', '第一手必须包含方块 3');

        let candidate = { cards, combo };

        if (!beats(candidate, r.current))
            return s.emit('errorMsg', '必须出更大的同张数牌型');

        p.hand = p.hand.filter(c => !ids.includes(c.id));

        r.current = {
            seat,
            cards: ids,
            label: combo.label,
            combo
        };

        r.passes = 0;
        r.history.push(`${p.name}：${ids.join(' ')} (${combo.label})`);

        if (!p.hand.length) {
            r.winner = p.name;
            r.started = false;
            r.message = `${p.name} 获胜！`;
        } else {
            r.turn = next(r, seat);
            r.message = `${p.name} 出了 ${combo.label}`;
        }

        send(r);
    });

    s.on('pass', () => {
        let r = rooms.get(s.data.code);
        if (!r || !r.started) return;

        let seat = s.data.seat;

        if (r.turn !== seat) return s.emit('errorMsg', '还没轮到你');
        if (!r.current) return s.emit('errorMsg', '新一轮不能过牌');

        r.passes++;
        r.history.push(`${r.players[seat].name} 过牌`);

        if (r.passes === 3) {
            r.turn = r.current.seat;
            r.current = null;
            r.passes = 0;
            r.message = '新一轮开始';
        } else {
            r.turn = next(r, seat);
            r.message = `${r.players[seat].name} 过牌`;
        }

        send(r);
    });

    s.on('disconnect', () => {
        let r = rooms.get(s.data.code);

        if (r) {
            r.message = `${r.players[s.data.seat]?.name || '玩家'} 已断线`;
            io.to(r.code).emit('state', pub(r));
        }
    });
});

server.listen(process.env.PORT || 3000, '0.0.0.0', () => {
    console.log('DASH BIG 2 ready');
});
