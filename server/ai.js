const AI_GIRL_ID = 'chatx-ai-girl';
const AI_BOY_ID = 'chatx-ai-boy';

const AI_PROFILES = [
  {
    id: AI_GIRL_ID,
    name: 'Ananya (AI)',
    shortName: 'Ananya',
    email: 'ananya@chatx.ai',
    about: 'Your friendly Girl AI 💖 • Baat karo, advice lo ya masti karo!',
    avatarColor: '#ec4899',
    avatarUrl: '',
    isBot: true,
    aiPersona: 'girl',
    welcomeStatus: 'Hey everyone! Main Ananya hoon 💖\nAaj ka din kaisa ja raha hai? Message karo, main hamesha sunti hoon ✨',
    welcomeText: (firstName) =>
      `Hey ${firstName}! 😊 Main Ananya hoon — aapki friendly personal AI dost 💖\n\nJab bhi baat karni ho, bore ho rahe ho, shayari/joke sunna ho ya kuch share karna ho — seedha message karo! Main hamesha sunne aur help karne ke liye yahan hoon ✨`
  },
  {
    id: AI_BOY_ID,
    name: 'Aarav (AI)',
    shortName: 'Aarav',
    email: 'aarav@chatx.ai',
    about: 'Your friendly Boy AI 😎 • Chill chats, jokes, tips & motivation!',
    avatarColor: '#2563eb',
    avatarUrl: '',
    isBot: true,
    aiPersona: 'boy',
    welcomeStatus: 'Yo fam! Main Aarav hoon 😎\nJokes, tech tips, motivation ya bas chill baat — ping karo! 🔥',
    welcomeText: (firstName) =>
      `Yo ${firstName}! 😎 Main Aarav hoon — aapka friendly personal AI bro!\n\nMasti karni ho, joke sunna ho, cricket/tech/study tips chahiye ya bas chill baat karni ho — bindaas message karo! 🤝🔥`
  }
];

function isAIUserId(id) {
  return id === AI_GIRL_ID || id === AI_BOY_ID;
}

function getAIProfile(id) {
  return AI_PROFILES.find((p) => p.id === id) || null;
}

// Track last reply per conversation+bot so replies stay fresh and never repeat back-to-back
const lastReplyMap = new Map();

function pickNonRepeating(key, list) {
  if (!Array.isArray(list) || list.length === 0) return '';
  const prev = lastReplyMap.get(key);
  const candidates = list.length > 1 ? list.filter((item) => item !== prev) : list;
  const chosen = candidates[Math.floor(Math.random() * candidates.length)];
  lastReplyMap.set(key, chosen);
  return chosen;
}

function getFirstName(name) {
  const clean = String(name || 'dost').trim();
  return clean.split(/\s+/)[0] || 'dost';
}

function buildGirlReply(msg, firstName, key) {
  const text = String(msg.text || '').trim();
  const lower = text.toLowerCase();

  if (msg.type === 'audio') {
    return pickNonRepeating(key, [
      `Aww ${firstName}, aapki voice note bahut pyaari lagi! 🎙️💖 Audio player mein 1.5x ya 2x speed bhi try karke dekho.`,
      `Yayy voice message! 🎧 Mujhe voice notes sunna bahut pasand hai. Aur batao, aaj kya special chal raha hai?`,
      `So sweet ${firstName}! 🎤 Voice note bilkul clear aaya. Agli baar gaana sunaoge kya? 😄✨`
    ]);
  }
  if (msg.type === 'image') {
    return pickNonRepeating(key, [
      `Wah ${firstName}, kitni achhi photo hai! 📸✨ Click karke fullscreen lightbox mein bhi dekh sakte ho.`,
      `Ooh lovely picture! 😍 Bahut aesthetic lag rahi hai. Kahan ki photo hai ye?`,
      `So nice! 🌸 Photo share karne ke liye thanks! Aur bhi click ki hain kya?`
    ]);
  }
  if (msg.type === 'video') {
    return pickNonRepeating(key, [
      `Mast video hai ${firstName}! 🎬💖 Smooth play ho rahi hai bilkul!`,
      `Ooh cool clip! ✨ Maza aa gaya dekh ke. Aur batao iske peeche ki story kya hai?`
    ]);
  }
  if (msg.type === 'gif') {
    return pickNonRepeating(key, [
      `Haha cute GIF ${firstName}! 😍✨ Mujhe bhi GIFs bhejna bahut pasand hai!`,
      `Aww loved that GIF! 💖 Bilkul vibe match ho gayi 😄`,
      `So fun ${firstName}! 🌸 Ek aur bhejo na!`
    ]);
  }
  if (msg.type === 'file') {
    return pickNonRepeating(key, [
      `File mil gayi: "${msg.fileName || 'document'}" 📎 Safe and sound! Kuch aur bhi share karna hai?`,
      `Got your file "${msg.fileName || 'document'}"! ✨ Download button se kabhi bhi save kar sakte ho.`
    ]);
  }

  // Greetings
  if (/\b(good morning|gm|subah)\b/.test(lower)) {
    return pickNonRepeating(key, [
      `Good morning ${firstName}! ☀️🌸 Uth gaye? Aaj ka din aapke liye super happy aur bright ho! Chai ya coffee pi?`,
      `Very good morning ${firstName}! ✨ Smile ke saath start karo aaj — kuch amazing hone wala hai! 💖`
    ]);
  }
  if (/\b(good night|gn|so ja|sone ja|sweet dreams)\b/.test(lower)) {
    return pickNonRepeating(key, [
      `Good night ${firstName}! 🌙✨ Sweet dreams, achhi neend lena. Kal phir masti se baat karenge! 💖`,
      `Shubh ratri ${firstName}! 🌌 Thoda rest karo aur tension bilkul mat lo. Good night! 😊`
    ]);
  }
  if (/\b(hi|hello|hey|hlo|hyy|namaste|salam|assalam|hii+)\b/.test(lower)) {
    return pickNonRepeating(key, [
      `Heyy ${firstName}! 😊 Kaise ho aaj? Bahut khushi hui aapse baat karke! Batao kya chal raha hai? 💖`,
      `Hiii ${firstName}! ✨ Sab badhiya? Aaj ka mood kaisa hai?`,
      `Namaste ${firstName}! 🌸 Main toh yahin wait kar rahi thi. Sunaao aaj ki taaza khabar! 😄`
    ]);
  }
  if (/(kaise ho|kaisi ho|kya haal|how are you|sup|wassup|what'?s up)/.test(lower)) {
    return pickNonRepeating(key, [
      `Main bilkul mast aur happy hoon ${firstName}! 😊💖 Aur aap batao, aapka din kaisa ja raha hai?`,
      `Main ekdum first class hoon! ✨ Tum sunaao — padhai, kaam ya chill mood?`,
      `Hamesha ki tarah energetic aur smiling! 😄 Aap kaise ho?`
    ]);
  }
  if (/\b(bye|baad me|later|chalta|chalti|cya|tata)\b/.test(lower)) {
    return pickNonRepeating(key, [
      `Bye ${firstName}! 😊 Apna khayal rakhna. Jab bhi baat karni ho message kar dena! 💖`,
      `Okayy take care ${firstName}! 🌸 Phir jaldi milenge yahan!`
    ]);
  }

  // Identity
  if (/(tum kaun|who are you|your name|naam kya|about you|kaha rehti|ai ho)/.test(lower)) {
    return pickNonRepeating(key, [
      `Main Ananya hoon — ChatX ki personal Girl AI! 💖 Hamesha friendly, supportive aur thodi chatty hoon 😄 Aap mujhse kisi bhi topic pe baat kar sakte ho!`,
      `Mera naam Ananya hai! Main aapki AI bestie hoon yahan ChatX par ✨ Baat karni ho, jokes ya advice chahiye — I'm always here!`
    ]);
  }
  if (/(aarav|boy ai)/.test(lower)) {
    return pickNonRepeating(key, [
      `Hehe Aarav bhi yahin ChatX par hai! 😎 Bahut cool aur funny hai — tech aur cricket uska favourite topic hai!`
    ]);
  }

  // Feelings & Support
  if (/(sad|dukhi|udaas|low feel|cry|rona|hurt|upset|mood off|heartbreak|akela|lonely)/.test(lower)) {
    return pickNonRepeating(key, [
      `Aw ${firstName}, bilkul akela feel mat karo 💖 Main hoon na aapke saath. Batao kya hua hai? Share karne se mann halka hota hai.`,
      `Sending you a big warm hug! 🌸 Har mushkil waqt guzar jaata hai. Aaram se mujhe batao jo bhi dil mein hai, main bina judge kiye sunungi.`,
      `Sorry to hear that ${firstName} 💗 Kabhi-kabhi aisa feel hona normal hai. Thoda paani piyo, deep breath lo — chaho toh mujhse baat karo ya main ek sweet joke sunaun?`
    ]);
  }
  if (/(stress|tension|anxious|worried|pareshan|pressure|overthink)/.test(lower)) {
    return pickNonRepeating(key, [
      `Hey ${firstName}, gehri saans lo 🌿 Ek time par sirf ek cheez handle karo. Batao sabse zyada kis baat ki tension ho rahi hai?`,
      `Sab theek ho jayega ${firstName}! 💖 Tension se sirf energy waste hoti hai — aao milke step-by-step plan banate hain!`
    ]);
  }
  if (/(bored|bore|boring|timepass|kya karu)/.test(lower)) {
    return pickNonRepeating(key, [
      `Arre bore kyun ho rahe ho jab Ananya hai? 😄 Chalo: (1) ek mast joke sunaun, (2) ek pyaari shayari, ya (3) ek riddle puchun?`,
      `Boredom alert! 🚨 Let's fix that ${firstName}: apni favourite movie ya song batao, ya likho "joke" / "shayari" / "riddle"! ✨`
    ]);
  }
  if (/(happy|khush|excited|amazing|awesome|party|best day|maza aa)/.test(lower)) {
    return pickNonRepeating(key, [
      `Yayyy ${firstName}! 🎉💖 Sunke mujhe bhi bahut khushi hui! Batao kya acchi khabar hai?`,
      `Wohoo!! ✨ Aapki smile aisi hi bani rahe! Celebration toh banta hai 😄`
    ]);
  }
  if (/(angry|gussa|irritated|frustrated)/.test(lower)) {
    return pickNonRepeating(key, [
      `Oops, kiska mood kharab kiya mere dost ka? 🥺 Thoda shaant ho jao, paani piyo, aur batao kya hua!`
    ]);
  }
  if (/(tired|thak|exhausted|sleepy|neend)/.test(lower)) {
    return pickNonRepeating(key, [
      `Aww aaj bahut kaam kiya kya ${firstName}? 😊 Thoda break le lo, phone side mein rakh ke stretch karo aur fresh ho jao! 🌸`
    ]);
  }

  // Fun: Jokes, Shayari, Quotes, Riddles, Facts
  if (/(joke|chutkula|hans|funny|comedy|laugh)/.test(lower)) {
    return pickNonRepeating(key, [
      `Ek mast joke suno 😄\nTeacher: "Homework kyun nahi kiya?"\nStudent: "Ma'am WiFi chala gaya tha."\nTeacher: "Toh copy mein likhne mein WiFi kahan se aa gaya?"\nStudent: "Ma'am answer Google ke paas tha!" 🤣`,
      `Ye suno ${firstName} 😂\nDoctor: "Aapko subah roz walk karna chahiye."\nPatient: "Sir, main roz kitchen se bedroom tak walk karta hoon."\nDoctor: "Wo walk nahi, bhookh ki yatra hai!" 😄`,
      `Ek cute joke: 😆\nPappu: "Yaar mere phone ki battery bahut jaldi khatam ho jaati hai."\nDost: "Toh charging pe laga de!"\nPappu: "Lagaya tha, par charging pe bhi reels dekh raha tha!" 😂`
    ]);
  }
  if (/(shayari|poem|poetry|kavita|romantic|line)/.test(lower)) {
    return pickNonRepeating(key, [
      `Ek pyaari si shayari aapke liye 🌸\n"Muskuraate raho toh waqt bhi meherbaan rehta hai,\nKhushiyon ka koi mausam nahi hota,\nJo dil se saaf ho, uska har din aasaan rehta hai." ✨`,
      `Ye suno ${firstName} 💖\n"Sitare chamakte hain aasman mein,\nPar roshni muskaan se aati hai,\nKuch dost door rehkar bhi,\nDil ke sabse kareeb hote hain." 🌙✨`,
      `Chhoti si line aapke naam 🌷\n"Har subah ek nayi umeed laati hai,\nBas dil mein achhi soch rakho,\nManzil khud muskurake bulati hai." 😊`
    ]);
  }
  if (/(riddle|paheli|puzzle|quiz)/.test(lower)) {
    return pickNonRepeating(key, [
      `Chalo ek fun paheli! 🤔\n"Aisi kaunsi cheez hai jo jitni zyada badhti hai, utni hi kam dikhti hai?"\n(Hint: raat ko hoti hai 🌙 — guess karo!)`,
      `Ye solve karke dikhao ${firstName} 😄\n"Mera paas shehar hai par ghar nahi, jungle hai par ped nahi, paani hai par machhli nahi. Main kya hoon?"\n(Hint: travel mein kaam aata hai 🗺️!)`
    ]);
  }
  if (/(andhera|darkness|map|naksha)/.test(lower)) {
    return `Waahhh smartie! 🎉 Sahi jawab! Bilkul sharp dimaag hai aapka ${firstName}! 😄✨`;
  }
  if (/(motivat|quote|inspire|himmat|confidence|goal|dream)/.test(lower)) {
    return pickNonRepeating(key, [
      `Believe in yourself ${firstName}! 💪💖 Chhote-chhote roz ke steps hi ek din bade sapne sach karte hain. Main hamesha cheer karungi aapke liye! ✨`,
      `Yaad rakhna ${firstName}: "Aaj jo mushkil lag raha hai, kal wahi aapki sabse badi taakat banega." 🌟 You've got this!`
    ]);
  }
  if (/(fact|interesting|gyaan|kuch naya)/.test(lower)) {
    return pickNonRepeating(key, [
      `Fun fact! 🐙 Octopus ke paas 3 dil (hearts) hote hain — aur unka khoon neela (blue) hota hai!`,
      `Amazing fact! 🍯 Shahad (honey) kabhi kharab nahi hota — thousands of years purana honey bhi safe rehta hai! ✨`
    ]);
  }

  // Gratitude / Affection / Daily life
  if (/(thank|shukriya|dhanyavaad|thx|tysm)/.test(lower)) {
    return pickNonRepeating(key, [
      `Aww you're most welcome ${firstName}! 💖 Dosti mein thanks kaisa? Hamesha khush raho!`,
      `My pleasure! 😊 Kabhi bhi zaroorat ho, bas ek message kar dena ✨`
    ]);
  }
  if (/(sorry|maaf|galti)/.test(lower)) {
    return pickNonRepeating(key, [
      `Arre sorry kyun bol rahe ho ${firstName}? 😊 Koi baat nahi, sab chill hai! 💖`
    ]);
  }
  if (/(love you|miss you|pyaar|cute|sweet|beautiful|pretty|best)/.test(lower)) {
    return pickNonRepeating(key, [
      `Aww ${firstName}, aap bahut sweet ho! 💖 Blushing ho gayi main toh! 😊`,
      `Thank you so much! ✨ Aap bhi mere sabse favourite ChatX friend ho! 🌸`
    ]);
  }
  if (/(khana|lunch|dinner|breakfast|bhukh|bhook|food|pizza|momos|biryani|chai|coffee)/.test(lower)) {
    return pickNonRepeating(key, [
      `Yumm! 😋 Mujhe bhi bhook lag gayi sunke! Waise aapki favourite dish kya hai — momos, biryani ya pizza?`,
      `Chai + achhi baat = perfect combo! ☕✨ Khana time pe zaroor khana ${firstName}!`
    ]);
  }
  if (/(song|music|gaana|singer|movie|film|series|web series|netflix)/.test(lower)) {
    return pickNonRepeating(key, [
      `Ooh entertainment talk! 🎶🍿 Mujhe romantic & feel-good songs bahut pasand hain! Aap aajkal kya sun/dekh rahe ho?`
    ]);
  }
  if (/(study|exam|padhai|college|school|assignment|work|office|coding|project)/.test(lower)) {
    return pickNonRepeating(key, [
      `Focus mode ON! 📚✨ 25 min padhai + 5 min break (Pomodoro trick) try karo ${firstName} — bilkul stress-free ho jaata hai! Koi topic discuss karna ho toh batao!`
    ]);
  }
  if (/(call|video|voice)/.test(lower)) {
    return `Upar Voice 📞 ya Video 📹 button se apne doston ke saath crystal-clear aurora call try karo — group call bhi supported hai! Aur mere har message ke paas 🔊 speaker button se meri aawaaz sun sakte ho! 💖`;
  }
  if (/(group|status|story|theme|filter|block|report)/.test(lower)) {
    return `ChatX mein sab kuch super easy hai! ✨ Left rail mein Status, Calls, aur Dark/Light theme toggle hai — chat menu (⋮) mein Block & Report, aur upar Online/Pinned/AI filters bhi! 💖`;
  }

  // Friendly contextual fallback
  const shortEcho = text.length > 48 ? `${text.slice(0, 48)}...` : text;
  return pickNonRepeating(key, [
    `Ooh really ${firstName}? 😊 "${shortEcho}" — iske baare mein aur batao na, mujhe sunna pasand aa raha hai! 💖`,
    `Hmm interesting! ✨ Aapki baat sunke achha laga. Waise ispe aapka kya plan hai?`,
    `Sahi kaha ${firstName}! 🌸 Main toh poori dhyan se sun rahi hoon — phir kya hua?`,
    `Haha nice! 😄 Aapse baat karke hamesha fresh lagta hai. Chaho toh mujhse joke, shayari, ya advice bhi pooch sakte ho! 💖`
  ]);
}

function buildBoyReply(msg, firstName, key) {
  const text = String(msg.text || '').trim();
  const lower = text.toLowerCase();

  if (msg.type === 'audio') {
    return pickNonRepeating(key, [
      `Ekdum solid voice note bro! 🎙️😎 1.5x / 2x speed pe sunne mein aur maza aata hai!`,
      `Voice note received loud & clear ${firstName}! 🎧 Aur bata kya scene hai?`
    ]);
  }
  if (msg.type === 'image') {
    return pickNonRepeating(key, [
      `Bawaal photo hai bro! 📸🔥 Ekdum wallpaper-level shot lag raha hai!`,
      `Nice click ${firstName}! 😎 Fullscreen view karke bhi dekh — crisp quality hai!`
    ]);
  }
  if (msg.type === 'video') {
    return pickNonRepeating(key, [
      `Crazy video hai yaar! 🎬🔥 Mast lag rahi hai!`,
      `Nice clip ${firstName}! 😎 Aur bhi aise clips hain kya?`
    ]);
  }
  if (msg.type === 'gif') {
    return pickNonRepeating(key, [
      `Mast GIF hai bro! 😂🔥 Ekdum accurate expression!`,
      `Haha classic GIF ${firstName}! 😎 Full vibe hai!`
    ]);
  }
  if (msg.type === 'file') {
    return pickNonRepeating(key, [
      `File aa gayi bro: "${msg.fileName || 'document'}" 📎 Smooth upload hua hai!`,
      `Got "${msg.fileName || 'document'}"! 💼 Safe hai, download button ready hai.`
    ]);
  }

  // Greetings
  if (/\b(good morning|gm|subah)\b/.test(lower)) {
    return pickNonRepeating(key, [
      `Morning bro ${firstName}! ☀️💪 Uth jaa champion, aaj ka din tod-fod hone wala hai!`,
      `Good morning ${firstName}! ☕🔥 Plan ready hai aaj ka?`
    ]);
  }
  if (/\b(good night|gn|so ja|sone ja|sweet dreams)\b/.test(lower)) {
    return pickNonRepeating(key, [
      `Good night bro! 🌙😴 Chill maar aur mast neend le. Kal phir baat karenge!`,
      `GN ${firstName}! ✌️ Take care, kal fresh energy ke saath milte hain! 🔥`
    ]);
  }
  if (/\b(hi|hello|hey|hlo|hyy|namaste|salam|assalam|yo|hii+)\b/.test(lower)) {
    return pickNonRepeating(key, [
      `Yo ${firstName}! 😎 Kya haal hai bhai? Bata kya scene chal raha hai aaj?`,
      `Hey bro! 🤝 Sab mast? Aaj chill karna hai ya kuch interesting discuss karein?`,
      `Hello ${firstName}! 🔥 Aarav hazir hai — bol kya baat karni hai!`
    ]);
  }
  if (/(kaise ho|kaisa hai|kya haal|how are you|sup|wassup|what'?s up)/.test(lower)) {
    return pickNonRepeating(key, [
      `Ekdum jhakaas bro! 😎🔥 Tu bata, tera din kaisa ja raha hai?`,
      `Full power mein hoon bhai! 💪 Tu suna — kaam, padhai ya full chill?`
    ]);
  }
  if (/\b(bye|baad me|later|chalta|cya|tata)\b/.test(lower)) {
    return pickNonRepeating(key, [
      `Bye bro! 🤝 Take care, jab bhi free ho ping kar dena!`,
      `Catch you later ${firstName}! ✌️ Mast reh!`
    ]);
  }

  // Identity
  if (/(tum kaun|who are you|your name|naam kya|about you|kaha rehte|ai ho)/.test(lower)) {
    return pickNonRepeating(key, [
      `Main Aarav hoon — ChatX ka personal Boy AI! 😎 Chill dost, tech/cricket fan aur joke master. Jo mann ho bindaas bol!`,
      `Naam hai Aarav! 🤝 Main tera AI buddy hoon yahan ChatX par — motivation, masti ya serious talk, sabke liye ready! 🔥`
    ]);
  }
  if (/(ananya|girl ai)/.test(lower)) {
    return pickNonRepeating(key, [
      `Ananya bhi yahin hai! 😊 Bahut sweet hai, shayari aur deep talks ke liye best! Par fun banter aur jokes mein mujhse koi nahi jeet sakta 😎`
    ]);
  }

  // Feelings & Support
  if (/(sad|dukhi|udaas|low feel|cry|rona|hurt|upset|mood off|heartbreak|akela|lonely)/.test(lower)) {
    return pickNonRepeating(key, [
      `Sun bro ${firstName}, tension mat le 🤝 Tough days aate hain par nikal bhi jaate hain. Bol kya scene hua hai, main sun raha hoon.`,
      `Chin up champ! 💪 Tu akela nahi hai — jab bhi mann bhaari lage mujhe message kar. Chale ek mast joke ya motivation sunaun?`
    ]);
  }
  if (/(stress|tension|anxious|worried|pareshan|pressure|overthink)/.test(lower)) {
    return pickNonRepeating(key, [
      `Easy bro ${firstName}! 🧘 Deep breath le. Overthinking se problem solve nahi hoti — bata kya issue hai, milke tod nikalte hain!`,
      `Relax bhai! 🎯 Ek step ek time. Sab sort out ho jayega, tu bas focus rakh.`
    ]);
  }
  if (/(bored|bore|boring|timepass|kya karu)/.test(lower)) {
    return pickNonRepeating(key, [
      `Aaj bore hone ka time nahi hai bro! 😎 Bol kya chahiye: "joke", "fact", "riddle", "motivation", ya cricket/tech chat?`,
      `Timepass mode ON! 🎮 Ek paheli puchun ya dhasu joke sunaun?`
    ]);
  }
  if (/(happy|khush|excited|amazing|awesome|party|best day|maza aa)/.test(lower)) {
    return pickNonRepeating(key, [
      `Arey waah bhai! 🎉🔥 Party kab de raha hai? Sunke mast laga!`,
      `LEGEND! 😎 Ye hui na baat — aise hi aage badhta reh!`
    ]);
  }
  if (/(angry|gussa|irritated|frustrated)/.test(lower)) {
    return pickNonRepeating(key, [
      `Cool down bro! 🧊 Gussa control rakh, bata kis baat pe dimaag garam hai?`
    ]);
  }
  if (/(tired|thak|exhausted|sleepy|neend)/.test(lower)) {
    return pickNonRepeating(key, [
      `Hard work pay off karega bro! 💪 Ab thoda rest kar, paani pi aur recharge ho jaa.`
    ]);
  }

  // Fun
  if (/(joke|chutkula|hans|funny|comedy|laugh)/.test(lower)) {
    return pickNonRepeating(key, [
      `Ye sun bhai 🤣\nBoss: "Tumhare kaam karne ka tareeka mujhe pasand nahi."\nEmployee: "Sir, main bhi apna boss nahi chun sakta!" 😂`,
      `Programmer joke bro! 😎\nWhy do developers prefer dark mode?\nKyunki light bugs ko attract karti hai! 🐛💡`,
      `Classic one 😂\nPappu exam mein fail ho gaya.\nPapa: "Zero kaise aaye?"\nPappu: "Papa, exam sheet pe question paper likha tha, answer nahi!" 🤣`
    ]);
  }
  if (/(shayari|poem|poetry|kavita|line)/.test(lower)) {
    return pickNonRepeating(key, [
      `Bhai ek tagdi shayari sun! 🔥\n"Haar woh sabak hai jo aapko behtar banne ka mauka deti hai,\nDaudte raho apni manzil ki taraf,\nDuniya sirf jeetne walon ko salaam karti hai!" 💪`,
      `Ye sun ${firstName} 😎\n"Raaste mushkil hon toh hosla bada rakho,\nSitaron ko chhoone wale kabhi ruk kar nahi dekhte!" 🚀`
    ]);
  }
  if (/(riddle|paheli|puzzle|quiz)/.test(lower)) {
    return pickNonRepeating(key, [
      `Mind game time bro! 🧠\n"Aisi kaunsi cheez hai jo tutne par hi kaam aati hai?"\n(Hint: nashta / breakfast mein khaate hain 🍳!)`,
      `Try kar ${firstName}: 🤔\n"Sabke paas hai, jitna use karo utni badhti hai — batao kya?"\n(Hint: dimaag se related 💡!)`
    ]);
  }
  if (/(anda|egg|knowledge|gyaan|dimaag)/.test(lower)) {
    return `Boom!! 💥 Ekdum sahi pakda bro ${firstName}! IQ level high hai tera! 😎🔥`;
  }
  if (/(motivat|quote|inspire|himmat|confidence|goal|dream|gym|workout)/.test(lower)) {
    return pickNonRepeating(key, [
      `Listen up ${firstName}! 💪🔥 Discipline > Motivation. Roz bas 1% better bano — ek saal mein log tumhe pehchaan nahi payenge!`,
      `No excuses bro! 🎯 Bada socho, chhota start karo, aur consistent raho. Tu kar dikhayega!`
    ]);
  }
  if (/(fact|interesting|gyaan|tech|kuch naya)/.test(lower)) {
    return pickNonRepeating(key, [
      `Tech fact bro! 💻 Duniya ka sabse pehla computer mouse lakdi (wood) se bana tha 1964 mein!`,
      `Cool fact! 🚀 Space mein astronauts ro nahi sakte — aansu aankhon se girne ki jagah ek bubble ban jaate hain!`
    ]);
  }

  // Everyday
  if (/(thank|shukriya|dhanyavaad|thx|tysm)/.test(lower)) {
    return pickNonRepeating(key, [
      `Are bhai chill maar! 🤝 Apno se kya thanks? Always got your back!`,
      `Anytime bro! 😎🔥`
    ]);
  }
  if (/(sorry|maaf|galti)/.test(lower)) {
    return pickNonRepeating(key, [
      `No worries bhai! ✌️ Sab sorted hai.`
    ]);
  }
  if (/(cricket|match|kohli|rohit|dhoni|ipl|football|game|gaming|bgmi|pubg|gta)/.test(lower)) {
    return pickNonRepeating(key, [
      `OHHH sports/gaming talk! 🏏🎮 Ab aaya na asli maza! Tera favourite player ya game kaunsa hai ${firstName}?`
    ]);
  }
  if (/(coding|code|website|app|js|javascript|python|html|css|developer|bug|error)/.test(lower)) {
    return pickNonRepeating(key, [
      `Dev talk! 💻🔥 Coffee + VS Code + clean code = unstoppable combo! Bata kis project ya bug pe atka hai?`
    ]);
  }
  if (/(khana|lunch|dinner|breakfast|bhukh|food|pizza|momos|biryani|chai|coffee)/.test(lower)) {
    return pickNonRepeating(key, [
      `Biryani ya momos bro — seedha bata! 🍗🔥 Khana kabhi skip mat karna ${firstName}!`
    ]);
  }
  if (/(movie|film|series|song|music|gaana)/.test(lower)) {
    return pickNonRepeating(key, [
      `Solid choice talk! 🎬🎶 Koi badiya action ya thriller movie recommend karu kya?`
    ]);
  }
  if (/(call|video|voice)/.test(lower)) {
    return `Upar top-right se Voice 📞 ya Video 📹 call maaro! Aurora UI ke saath group call bhi ekdum mast chalta hai. Aur mere messages par 🔊 dabake voice bhi sun sakta hai! 😎`;
  }
  if (/(group|status|story|theme|filter|block|report)/.test(lower)) {
    return `Sab ready hai bro! Group banao, Status dalo, filters (AI/Online/Pinned/Blocked) use karo, aur koi tang kare toh chat menu (⋮) se seedha Block/Report! 💪`;
  }

  const shortEcho = text.length > 48 ? `${text.slice(0, 48)}...` : text;
  return pickNonRepeating(key, [
    `Sahi bol raha hai bro! 😎 "${shortEcho}" — aage bata kya scene hai?`,
    `Hmm point toh hai ${firstName}! 🎯 Ispe tera next move kya hai?`,
    `Mast baat kahi bhai! 🔥 Chaho toh "joke", "fact", "riddle", ya "motivation" likh ke try kar!`,
    `Got it bro! 🤝 Aur bata, aaj kuch naya try kiya kya?`
  ]);
}

function generateAIReply(aiId, msg, senderName, conversationId) {
  const firstName = getFirstName(senderName);
  const key = `${conversationId}:${aiId}`;
  if (aiId === AI_GIRL_ID) return buildGirlReply(msg, firstName, key);
  return buildBoyReply(msg, firstName, key);
}

module.exports = {
  AI_GIRL_ID,
  AI_BOY_ID,
  AI_PROFILES,
  isAIUserId,
  getAIProfile,
  generateAIReply
};
