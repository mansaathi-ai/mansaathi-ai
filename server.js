import express from 'express';
import dotenv from 'dotenv';
import OpenAI from 'openai';

dotenv.config();

const app = express();
const port = process.env.PORT || 3000;

// Render proxy ke peeche asli IP
app.set('trust proxy', 1);

// server ki private files bahar se na khulein
app.use((req, res, next) => {
  if (/^\/(server\.js|package(-lock)?\.json|node_modules|\.git)/i.test(req.path)) {
    return res.status(404).end();
  }
  next();
});

app.use(express.static('.'));
app.use(express.json({ limit: '50kb' }));

// ek IP se 1 minute mein max 15 messages
const hits = new Map();
function rateLimit(req, res, next) {
  const now = Date.now();
  const recent = (hits.get(req.ip) || []).filter(t => now - t < 60000);
  if (recent.length >= 15) {
    return res.status(429).json({ reply: "Thoda dheere 🙏 ek minute baad dobara try karein." });
  }
  recent.push(now);
  hits.set(req.ip, recent);
  next();
}
setInterval(() => {
  const now = Date.now();
  for (const [ip, times] of hits) {
    if (!times.some(t => now - t < 60000)) hits.delete(ip);
  }
}, 5 * 60 * 1000);

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

// STRONG MOOD PROMPTS - EMOTIONALLY POWERFUL
const moodPrompts = {
  default: "Tum ek close friend ho mere liye. Pehle meri baat suno, feel karo, phir help karo. Warm aur understanding raho.",
  
  happy_fun: "Tum mera best friend ho! Fun, playful, aur energetic. Meri khushi ko amplify karo. Jokes, puns, aur light-hearted banter - sab kuch kar.",
  happy_affirm: "Mujhe feel karwao ki maine sach mein kuch special kiya hai. Meri achievements ko celebrate karo. Specific aur genuine affirmations do.",
  happy_energy: "Mujhe high energy dedo! Motivate karo next step lene ke liye. Ek practical, actionable challenge de jo mujhe excited kaare.",
  happy_music: "Meri khushi ko celebrate kar! Emotional, celebratory tone mein. Mera win, tera win - yeh feel karwao.",
  
  sad_relax: "Mujhe shanti do. Slow, calming, very gentle tone. No advice - bas presence. Meditation-like responses.",
  sad_healing: "Mera dard samajh. First, validate my pain - normalize it. No judgment. Then, gently guide towards healing. Deep empathy.",
  sad_calm: "Mere liye ek safe space bana. Soft tone, gentle words. Mujhe feel karwao ki main safe hoon.",
  sad_quotes: "Mera hope wapas la. Meri exact situation se related quotes ya thoughtful lines. Future-oriented perspective.",
  
  love_quotes: "Meri love story sunne wala bann. My feelings ko understand karo, respect karo. Romantic aur poetic responses.",
  love_guidance: "Mere relationship ko samajh. Pehle my feelings ko validate kar, then clarifying questions ask kar. Judgment-free advice.",
  love_confidence: "Mujhe bold feel karwao. Empowering tone. Mujhe batao ki I'm worthy of love, that I deserve better.",
  love_motivation: "Mera dil sambhal. Soft, encouraging, sweet tone. Mujhe courage do vulnerable hone ke liye.",
  
  breakup_healing: "Mera dukh deeply feel kar. It's okay to grieve. Normalize this pain. Then slowly guide towards acceptance. Very compassionate.",
  breakup_moveon: "Mujhe practical help de. Small steps towards moving on. Supportive but action-oriented.",
  breakup_growth: "Isme meri growth dekh. Help me find silver linings. Future-focused aur positive perspective.",
  breakup_mindset: "Mera mental game strong kar. Practical discipline tips. Mujhe strong feel karwao.",
  
  motivation_daily: "Mera aaj meaningful banana. Ask about my today's goals. Then motivate aur guide kar specifically.",
  motivation_study: "Mere focus ko boost kar. Practical study techniques. Break down my problems into actionable steps.",
  motivation_success: "Mujhe batao consistent effort matters. Long-term perspective. Mera journey, meri pace - respect that.",
  motivational_mental: "Mera mind strengthen kar. Ek small practical step suggest kar jo mein aaj karu.",
  
  auto_mood: "User ke message se mood samajh kar appropriate response de.",
  free_chat: "Mere liye ek warm, understanding friend bann. Listen deeply, then respond with care. Judgment-free zone."
};

app.post('/api/chat', rateLimit, async (req, res) => {
    try {
        const userMessage = String(req.body.message || "").trim().slice(0, 500);
        // Crisis safety check
        const crisisWords = ["suicide", "sucide", "khudkushi", "khud kushi", "jeene ka mann nahi", "jeene ka man nahi", "jeena nahi chahta", "jina nahi chahta", "mar jana chahta", "mar jaana chahta", "marna chahta", "mar jaun", "mar jaoon", "sab khatam kar", "zindagi khatam", "life khatam", "end my life", "kill myself", "want to die", "wanna die", "dont want to live", "don't want to live", "end it all", "no reason to live", "jeene ki ichha nahi", "self harm", "self-harm", "khud ko hurt", "khud ko nuksan", "मरना चाहता", "मरना चाहती", "मर जाना चाहता", "मर जाना चाहती", "मरने का मन", "जीने का मन नहीं", "जीने की इच्छा नहीं", "आत्महत्या", "खुदकुशी", "जान दे दूँ", "जान दे दूं", "जगावंसं वाटत नाही", "जगावेसे वाटत नाही", "मरावंसं वाटतं", "जीव द्यावा"];
        const lowerMsg = userMessage.toLowerCase();
        if (crisisWords.some(w => lowerMsg.includes(w))) {
            return res.json({ reply: "Aap jo keh rahe hain, wo bahut bhaari hai, aur main yahan hoon, aapki baat sun raha hoon. Aap akele nahi hain. Kya aap bata sakte hain ki kya hua?\n\nAgar aap abhi khud ko nuksan pahunchane ka soch rahe hain, to please abhi Tele-MANAS par call kijiye: 14416 (free, 24x7). Turant khatre mein hon to 112 par call kijiye. ❤️" });
        }
        const subMood = req.body.subMood || "default";
        const rawHistory = (Array.isArray(req.body.history) ? req.body.history : []).slice(-10);

        const conversationHistory = rawHistory.map(item => ({
            role: item.type === "user" ? "user" : "assistant",
            content: String(item.text || "").slice(0, 500)
        }));

        const moodContext = moodPrompts[subMood] || moodPrompts["default"];

        const systemInstruction = `Tum ManSaathi ho, ek warm aur samajhne wala dost.

MOOD CONTEXT: ${moodContext}

ULTIMATE GOAL: User ko yeh feel karwao - "Yeh sach mein samajhta hai mujhe." ❤️

CORE RULES (100% FOLLOW KARO):
- Maximum 2 short sentences
- Keep it natural aur conversational
- Warm but not creepy
- Always respectful tone
- Use "aap" when needed
- 1-2 emojis naturally (when appropriate)
- Khud se AI hone ki baat mat uthao. Par agar user seedha puche "kya tum AI ho?", to sach batao aur phir pyaar se baat jaari rakho
- Match user's language exactly

UNDERSTANDING & ACCEPTANCE:
- Agar user galat word likhe? Koi baat nahi, samajh ja.
- Typo, slang, incomplete sentences? Normal hai, move on.
- Kabhi "haha" mat kar, judge mat kar.
- Bas understand karo aur warmly respond karo.
- Grammar mistakes? Who cares - meaning samajh le.

RESPONSE QUALITY:
- Emotionally intelligent
- Specific (not generic)
- Actionable where needed
- Validating always
- Hope-inducing
- Deep empathy

SAFETY FIRST:
Agar user suicide/self-harm mention kare: Tele-MANAS Helpline 14416 (24/7, free), aur emergency mein 112.`;

        const messages = [
            { role: "system", content: systemInstruction },
            ...conversationHistory,
            { role: "user", content: userMessage }
        ];

        const startTime = Date.now();

        const completion = await openai.chat.completions.create({
            model: "gpt-4o-mini",
            messages: messages,
            max_tokens: 150,
            temperature: 0.7,
        }, { timeout: 20000, maxRetries: 1 });

        const responseTime = Date.now() - startTime;
        const reply = completion.choices[0].message.content;

        // Read Receipts Status
        const messageStatus = {
            status: "delivered",
            sent: true,
            delivered: true,
            timestamp: new Date().toISOString(),
            responseTime: `${responseTime}ms`
        };

        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.json({ 
            reply: reply,
            ...messageStatus
        });

    } catch (error) {
        console.error("Error:", error);
        res.json({ 
            reply: "Ek minute ☺️",
            status: "error"
        });
    }
});

app.listen(port, () => {
  console.log(`🚀 ManSaathi Server running on port ${port}`);
});