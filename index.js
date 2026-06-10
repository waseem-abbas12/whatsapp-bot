const { makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const qrcode = require('qrcode-terminal');
const axios = require('axios');
const fs = require('fs');

// APNI DIFY API KEY YAHAN LAGAO
const DIFY_API_URL = 'https://api.dify.ai/v1/chat-messages';
const DIFY_API_KEY = 'app-EDAZnbAh6Yp7O8wbbDdIwPY1';

const DB_FILE = './customer_tracker.json';

function loadTracker() {
    if (fs.existsSync(DB_FILE)) {
        return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    }
    return {};
}

function saveTracker(data) {
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

async function connectToWhatsApp() {
    // Latest WhatsApp version fetch karo
    const { version, isLatest } = await fetchLatestBaileysVersion();
    console.log(`Using WA version ${version.join('.')}, isLatest: ${isLatest}`);
    
    const { state, saveCreds } = await useMultiFileAuthState('auth_info_baileys');
    
    const sock = makeWASocket({
        auth: state,
        printQRInTerminal: true,  // QR terminal mein dikhega
        version: version,          // latest version use karo
        browser: ['Windows', 'Chrome', '130.0.0'],
        syncFullHistory: false,
        markOnlineOnConnect: true,
        connectTimeoutMs: 60000,
        defaultQueryTimeoutMs: 60000,
        keepAliveIntervalMs: 10000
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect, qr } = update;
        
        if (qr) {
            console.log("\n🔴 SCAN THIS QR CODE WITH WHATSAPP:\n");
            qrcode.generate(qr, { small: true });
            console.log("\n⚡ Scan karne ke baad bot automatically connect ho jayega!\n");
        }
        
        if (connection === 'close') {
            const statusCode = lastDisconnect?.error?.output?.statusCode;
            const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
            console.log(`Connection closed. Status: ${statusCode}, Reconnecting: ${shouldReconnect}`);
            if (shouldReconnect) {
                console.log("🔄 5 seconds mein reconnect kar raha hai...");
                setTimeout(() => connectToWhatsApp(), 5000);
            } else {
                console.log("❌ Logged out. Please delete auth_info_baileys folder and restart.");
            }
        } else if (connection === 'open') {
            console.log('\n✅ ========================================');
            console.log('🎉 ABBAS CONSULTANTS BOT ACTIVE!');
            console.log('✅ Auto-Recall system chalu hai.');
            console.log('========================================\n');
            setInterval(() => { checkAndSendRecalls(sock); }, 60 * 60 * 1000);
        }
    });

    sock.ev.on('messages.upsert', async (m) => {
        const msg = m.messages[0];
        if (!msg.message || msg.key.fromMe) return;

        const senderNumber = msg.key.remoteJid;
        const incomingText = msg.message.conversation || msg.message.extendedTextMessage?.text;

        if (!incomingText) return;

        console.log(`📩 Message from ${senderNumber}: ${incomingText.substring(0, 50)}`);

        const tracker = loadTracker();
        tracker[senderNumber] = { lastSeen: Date.now(), needsRecall: true };
        saveTracker(tracker);

        try {
            const response = await axios.post(DIFY_API_URL, {
                inputs: {},
                query: incomingText,
                response_mode: "blocking",
                user: senderNumber.replace('@s.whatsapp.net', '')
            }, {
                headers: {
                    'Authorization': `Bearer ${DIFY_API_KEY}`,
                    'Content-Type': 'application/json'
                },
                timeout: 30000
            });

            const botReply = response.data.answer;
            await sock.sendMessage(senderNumber, { text: botReply });
            console.log(`🤖 Reply sent to ${senderNumber}`);

        } catch (error) {
            console.error("❌ Dify Error:", error.message);
            await sock.sendMessage(senderNumber, { text: "Assalam-o-Alaikum! Thodi der baat karte hain? Main abhi free hota hoon 🤝" });
        }
    });
}

async function checkAndSendRecalls(sock) {
    const tracker = loadTracker();
    const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;
    const now = Date.now();

    for (const senderNumber in tracker) {
        const customer = tracker[senderNumber];
        if (customer.needsRecall && (now - customer.lastSeen >= THREE_DAYS_MS)) {
            try {
                const followUps = [
                    "AoA bhaiya! Kaise hain? Jo project aap discuss kar rahe the, uspar koi mazeed plan banana hai?",
                    "Assalam-o-Alaikum! Umeed hai aap khairiat se honge. Senior consultant aapke liye strategy ready kar chuke hain.",
                    "Hi! Aapke requirements par team ne kaam kar liya hai. Kab free hain baat karne ke liye?"
                ];
                const randomMessage = followUps[Math.floor(Math.random() * followUps.length)];
                await sock.sendMessage(senderNumber, { text: randomMessage });
                customer.needsRecall = false;
                saveTracker(tracker);
                console.log(`📨 Follow-up sent to ${senderNumber}`);
            } catch (err) {
                console.error("❌ Follow-up Error:", err.message);
            }
        }
    }
}

console.log("🚀 Starting WhatsApp Bot...");
console.log("⏳ Connecting to WhatsApp...\n");
connectToWhatsApp();