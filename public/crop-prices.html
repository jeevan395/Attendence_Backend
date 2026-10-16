<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Crop prices</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Manrope:wght@600;700;800&family=Inter:wght@400;500;600&family=Noto+Sans+Telugu:wght@500;700&family=Noto+Sans+Devanagari:wght@500;700&family=Noto+Sans+Tamil:wght@500;700&family=Noto+Sans+Kannada:wght@500;700&display=swap" rel="stylesheet">
<style>
:root{--green:#16a34a;--up:#15803d;--down:#dc2626;--card:#fff;--ink:#17181a;--soft:#4b5563;--line:#e7e5e0;--page:#fbfaf8;--fnt:'Inter','Noto Sans Telugu','Noto Sans Devanagari','Noto Sans Tamil','Noto Sans Kannada',sans-serif;--fnt2:'Manrope','Noto Sans Telugu','Noto Sans Devanagari','Noto Sans Tamil','Noto Sans Kannada',sans-serif}
@media (prefers-color-scheme:dark){:root{--card:#1a1d18;--ink:#f3f4f1;--soft:#b4b9b0;--line:#2a2d27;--page:#10120f;--up:#4ade80;--down:#f87171}}
*{box-sizing:border-box}
body{margin:0;background:var(--page);color:var(--ink);font-family:var(--fnt);font-size:15px;line-height:1.45}
.wrap{max-width:1000px;margin:0 auto;padding:16px 4vw 48px}
.top{display:flex;justify-content:space-between;align-items:center;gap:10px}
.back{display:inline-flex;align-items:center;gap:6px;background:var(--card);color:var(--ink);border:1px solid var(--line);border-radius:20px;padding:8px 16px;font:600 14px var(--fnt);cursor:pointer;text-decoration:none}
.lang{background:var(--card);color:var(--ink);border:1px solid var(--line);border-radius:20px;padding:8px 12px;font:600 14px var(--fnt);cursor:pointer}
h1{font-family:var(--fnt2);font-weight:800;font-size:clamp(26px,6vw,40px);margin:18px 0 2px;text-align:center}
.sub{text-align:center;color:var(--soft);margin:0 0 14px}
.pickbtn{display:block;width:100%;max-width:420px;margin:0 auto 12px;padding:12px;border-radius:14px;border:1px solid var(--line);background:var(--card);color:var(--ink);font:600 15px var(--fnt);cursor:pointer}
.picker{display:none;max-width:420px;margin:0 auto 14px;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px 14px}
.pl{max-height:52vh;overflow:auto}
.picker label{display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--line);font-size:16px}
.picker label:last-of-type{border-bottom:0}
.picker input[type=checkbox]{width:20px;height:20px;accent-color:var(--green);flex:none}
.srch{display:block;width:100%;padding:10px 12px;font:15px var(--fnt);color:var(--ink);background:var(--card);border:1px solid var(--line);border-radius:10px;margin:0 0 10px}
.srch:focus{outline:2px solid var(--green);outline-offset:1px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:8px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:10px 12px;cursor:pointer;text-align:left;font:inherit;color:inherit;width:100%;display:block}
.card.nc{cursor:default}
.card:active{transform:scale(.99)}
.card.nc:active{transform:none}
.card:focus-visible{outline:3px solid var(--ink);outline-offset:3px}
.r1,.r2{display:flex;justify-content:space-between;align-items:baseline;gap:8px}
.r2{margin-top:3px}
.te{font-family:var(--fnt2);font-weight:700;font-size:16px;margin:0;line-height:1.25}
.en{font-family:var(--fnt);font-size:11px;font-weight:400;color:var(--soft);margin-left:5px}
.price{font-family:var(--fnt2);font-weight:700;font-size:18px;margin:0;line-height:1.2;white-space:nowrap}
.price small{font-size:11px;font-weight:600;color:var(--soft)}
.sm{font-size:11.5px;color:var(--soft);margin:0}
.mm{font-size:13px;margin:0}
.upd{font-size:11px;color:var(--soft);margin:4px 0 0}
.chg{font-weight:600;font-size:13px;white-space:nowrap}
.up{color:var(--up)}.down{color:var(--down)}.same{color:var(--soft)}
.none{font-size:13px;color:var(--soft);margin:6px 0 0}
.msg{text-align:center;color:var(--soft);padding:40px 10px;grid-column:1/-1}
#detail{display:none}
.dh{font-family:var(--fnt2);font-weight:800;font-size:20px;margin:14px 0 10px}
.topnav-inner{display:flex;justify-content:flex-end;margin-bottom:8px}
.topnav-inner:empty{display:none}
.topnav-inner .ma-user{color:var(--ink);font-size:13px}
.topnav-inner .ma-user button{border:1px solid var(--line);color:var(--ink);background:var(--card)}
/* market cards inside a state: a little more space between lines */
#mg .card{padding:12px 14px}
#mg .r2{margin-top:8px}
#mg .upd{margin-top:8px}
.datebar{display:flex;justify-content:center;align-items:center;gap:8px;margin:0 auto 12px}
.datebar label{font-size:13px;font-weight:600;color:var(--soft)}
.datebar input{padding:8px 10px;font:14px var(--fnt);color:var(--ink);background:var(--card);border:1px solid var(--line);border-radius:10px}
.datebar input:focus{outline:2px solid var(--green);outline-offset:1px}
/* like / comments / share */
.soc{max-width:640px;margin:26px auto 0;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:10px 12px}
.sbar{display:flex;gap:8px;flex-wrap:wrap}
.sb{display:inline-flex;align-items:center;gap:6px;background:var(--card);color:var(--ink);border:1px solid var(--line);border-radius:18px;padding:6px 12px;font:600 13px var(--fnt);cursor:pointer}
.sb.on{color:var(--down);border-color:var(--down)}
.spanel{display:none;gap:8px;margin-top:8px;flex-wrap:wrap}
.spanel.open{display:flex}
.spanel a,.spanel button{display:inline-block;background:var(--card);color:var(--ink);border:1px solid var(--line);border-radius:10px;padding:6px 12px;font:600 13px var(--fnt);cursor:pointer;text-decoration:none}
.slist{margin-top:10px;max-height:300px;overflow:auto}
.sc{padding:8px 0;border-top:1px solid var(--line)}
.sc:first-child{border-top:0}
.sn{font-size:12.5px;font-weight:600;margin:0}
.sn span{font-weight:400;color:var(--soft);font-size:11px;margin-left:6px}
.st{font-size:13.5px;margin:2px 0 0;white-space:pre-wrap;word-break:break-word}
.snone{font-size:13px;color:var(--soft);margin:4px 0}
.sform{display:flex;gap:8px;margin-top:10px;align-items:flex-end}
.sform textarea{flex:1;resize:none;padding:8px 10px;font:14px var(--fnt);color:var(--ink);background:var(--card);border:1px solid var(--line);border-radius:10px}
.sform textarea:focus{outline:2px solid var(--green);outline-offset:1px}
.sform button{background:var(--green);color:#fff;border:0;border-radius:10px;padding:9px 14px;font:600 13px var(--fnt);cursor:pointer}
.smsg{font-size:12px;color:var(--soft);margin:6px 0 0;min-height:14px}
</style>
</head>
<body>
<div class="wrap">
  <div class="topnav-inner"></div>
  <div class="top">
    <a class="back" id="back" href="home.html?crops=1">← Back</a>
    <select class="lang" id="lang" aria-label="Language">
      <option value="en">English</option>
      <option value="te">తెలుగు</option>
      <option value="hi">हिन्दी</option>
      <option value="ta">தமிழ்</option>
      <option value="kn">ಕನ್ನಡ</option>
    </select>
  </div>
  <div id="home">
    <h1 id="title">Crop prices</h1>
    <p class="sub" id="sub">Price per kg</p>
    <div class="datebar"><label id="dLbl" for="dt"></label><input type="date" id="dt"></div>
    <button class="pickbtn" id="pickBtn" type="button">Select other states</button>
    <div class="picker" id="picker"></div>
    <div class="grid" id="grid"></div>
  </div>
  <div id="detail"></div>
  <div class="soc" id="soc">
    <div class="sbar">
      <button type="button" class="sb" id="sLike"><span id="sLikeI">♡</span> <span id="sLikeT"></span> <span id="sLikeN">0</span></button>
      <button type="button" class="sb" id="sCmt">💬 <span id="sCmtT"></span> <span id="sCmtN">0</span></button>
      <button type="button" class="sb" id="sShare">↗ <span id="sShareT"></span></button>
    </div>
    <div class="spanel" id="sPanel">
      <a id="sWa" href="#" target="_blank" rel="noopener"></a>
      <button type="button" id="sCopy"></button>
    </div>
    <div class="slist" id="sList"></div>
    <div class="sform">
      <textarea id="sTxt" rows="2" maxlength="500"></textarea>
      <button type="button" id="sPost"></button>
    </div>
    <p class="smsg" id="sMsg"></p>
  </div>
</div>
<script>
var API="";
var LOC={en:"en-IN",te:"te-IN",hi:"hi-IN",ta:"ta-IN",kn:"kn-IN"};
var UI={
en:{back:"← Back",title:"prices",sub:"Price per kg",unit:"/kg",pick:"Select other states",done:"Done",loading:"Loading prices...",none:"No price today",markets:"markets",updated:"Updated",min:"Min",max:"Max",same:"no change",na:"Prices are not available yet. Please check again soon.",fail:"Could not load prices. Check your internet and refresh.",all:"Select all",search:"Search state",msearch:"Search market",nores:"Nothing found"},
te:{back:"← వెనక్కి",title:"ధరలు",sub:"కిలో ధర",unit:"/కిలో",pick:"ఇతర రాష్ట్రాలను ఎంచుకోండి",done:"పూర్తి",loading:"ధరలు లోడ్ అవుతున్నాయి...",none:"ఈరోజు ధర లేదు",markets:"మార్కెట్లు",updated:"అప్‌డేట్",min:"కనిష్ట",max:"గరిష్ట",same:"మార్పు లేదు",na:"ధరలు ఇంకా అందుబాటులో లేవు. కొంతసేపటి తర్వాత చూడండి.",fail:"ధరలు లోడ్ కాలేదు. ఇంటర్నెట్ చూసి మళ్లీ ప్రయత్నించండి.",all:"అన్నీ ఎంచుకోండి",search:"రాష్ట్రం వెతకండి",msearch:"మార్కెట్ వెతకండి",nores:"ఏమీ దొరకలేదు"},
hi:{back:"← वापस",title:"के भाव",sub:"प्रति किलो भाव",unit:"/किलो",pick:"दूसरे राज्य चुनें",done:"हो गया",loading:"भाव लोड हो रहे हैं...",none:"आज का भाव नहीं",markets:"मंडियां",updated:"अपडेट",min:"न्यूनतम",max:"अधिकतम",same:"कोई बदलाव नहीं",na:"भाव अभी उपलब्ध नहीं हैं। कृपया बाद में देखें।",fail:"भाव लोड नहीं हो सके। इंटरनेट जांचें और पुनः प्रयास करें।",all:"सभी चुनें",search:"राज्य खोजें",msearch:"मंडी खोजें",nores:"कुछ नहीं मिला"},
ta:{back:"← பின்னால்",title:"விலை",sub:"ஒரு கிலோ விலை",unit:"/கிலோ",pick:"மற்ற மாநிலங்களைத் தேர்ந்தெடுக்கவும்",done:"முடிந்தது",loading:"விலைகள் ஏற்றப்படுகின்றன...",none:"இன்று விலை இல்லை",markets:"சந்தைகள்",updated:"புதுப்பிப்பு",min:"குறைந்தபட்சம்",max:"அதிகபட்சம்",same:"மாற்றம் இல்லை",na:"விலைகள் இன்னும் கிடைக்கவில்லை. சிறிது நேரம் கழித்துப் பார்க்கவும்.",fail:"விலைகளை ஏற்ற முடியவில்லை. இணையத்தைச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.",all:"அனைத்தையும் தேர்ந்தெடு",search:"மாநிலத்தைத் தேடுங்கள்",msearch:"சந்தையைத் தேடுங்கள்",nores:"எதுவும் கிடைக்கவில்லை"},
kn:{back:"← ಹಿಂದೆ",title:"ಬೆಲೆ",sub:"ಪ್ರತಿ ಕೆಜಿ ಬೆಲೆ",unit:"/ಕೆಜಿ",pick:"ಇತರ ರಾಜ್ಯಗಳನ್ನು ಆಯ್ಕೆಮಾಡಿ",done:"ಮುಗಿಯಿತು",loading:"ಬೆಲೆಗಳು ಲೋಡ್ ಆಗುತ್ತಿವೆ...",none:"ಇಂದು ಬೆಲೆ ಇಲ್ಲ",markets:"ಮಾರುಕಟ್ಟೆಗಳು",updated:"ಅಪ್‌ಡೇಟ್",min:"ಕನಿಷ್ಠ",max:"ಗರಿಷ್ಠ",same:"ಬದಲಾವಣೆ ಇಲ್ಲ",na:"ಬೆಲೆಗಳು ಇನ್ನೂ ಲಭ್ಯವಿಲ್ಲ. ಸ್ವಲ್ಪ ಸಮಯದ ನಂತರ ನೋಡಿ.",fail:"ಬೆಲೆಗಳನ್ನು ಲೋಡ್ ಮಾಡಲು ಆಗಲಿಲ್ಲ. ಇಂಟರ್ನೆಟ್ ಪರಿಶೀಲಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",all:"ಎಲ್ಲವನ್ನೂ ಆಯ್ಕೆಮಾಡಿ",search:"ರಾಜ್ಯ ಹುಡುಕಿ",msearch:"ಮಾರುಕಟ್ಟೆ ಹುಡುಕಿ",nores:"ಏನೂ ಸಿಗಲಿಲ್ಲ"}
};
var CROPN={
brinjal:{en:"Brinjal",te:"వంకాయ",hi:"बैंगन",ta:"கத்தரிக்காய்",kn:"ಬದನೆಕಾಯಿ"},
cucumber:{en:"Cucumber",te:"దోసకాయ",hi:"खीरा",ta:"வெள்ளரிக்காய்",kn:"ಸೌತೆಕಾಯಿ"},
chilli:{en:"Green chilli",te:"పచ్చిమిర్చి",hi:"हरी मिर्च",ta:"பச்சை மிளகாய்",kn:"ಹಸಿರು ಮೆಣಸಿನಕಾಯಿ"},
onion:{en:"Onion",te:"ఉల్లిపాయ",hi:"प्याज",ta:"வெங்காயம்",kn:"ಈರುಳ್ಳಿ"},
ladyfinger:{en:"Ladies finger",te:"బెండకాయ",hi:"भिंडी",ta:"வெண்டைக்காய்",kn:"ಬೆಂಡೆಕಾಯಿ"}
};
var ST={
"Andhra Pradesh":{te:"ఆంధ్రప్రదేశ్",hi:"आंध्र प्रदेश",ta:"ஆந்திரப் பிரதேசம்",kn:"ಆಂಧ್ರ ಪ್ರದೇಶ"},
"Telangana":{te:"తెలంగాణ",hi:"तेलंगाना",ta:"தெலங்கானா",kn:"ತೆಲಂಗಾಣ"},
"Tamil Nadu":{te:"తమిళనాడు",hi:"तमिलनाडु",ta:"தமிழ்நாடு",kn:"ತಮಿಳುನಾಡು"},
"Karnataka":{te:"కర్ణాటక",hi:"कर्नाटक",ta:"கர்நாடகா",kn:"ಕರ್ನಾಟಕ"},
"NCT of Delhi":{te:"ఢిల్లీ",hi:"दिल्ली",ta:"டெல்லி",kn:"ದೆಹಲಿ"},
"Maharashtra":{te:"మహారాష్ట్ర",hi:"महाराष्ट्र",ta:"மகாராஷ்டிரா",kn:"ಮಹಾರಾಷ್ಟ್ರ"},
"Kerala":{te:"కేరళ",hi:"केरल",ta:"கேரளா",kn:"ಕೇರಳ"},
"Odisha":{te:"ఒడిశా",hi:"ओडिशा",ta:"ஒடிசா",kn:"ಒಡಿಶಾ"},
"Gujarat":{te:"గుజరాత్",hi:"गुजरात",ta:"குஜராத்",kn:"ಗುಜರಾತ್"},
"Rajasthan":{te:"రాజస్థాన్",hi:"राजस्थान",ta:"ராஜஸ்தான்",kn:"ರಾಜಸ್ಥಾನ"},
"Madhya Pradesh":{te:"మధ్యప్రదేశ్",hi:"मध्य प्रदेश",ta:"மத்தியப் பிரதேசம்",kn:"ಮಧ್ಯ ಪ್ರದೇಶ"},
"Uttar Pradesh":{te:"ఉత్తరప్రదేశ్",hi:"उत्तर प्रदेश",ta:"உத்தரப் பிரதேசம்",kn:"ಉತ್ತರ ಪ್ರದೇಶ"},
"Bihar":{te:"బీహార్",hi:"बिहार",ta:"பீகார்",kn:"ಬಿಹಾರ"},
"West Bengal":{te:"పశ్చిమ బెంగాల్",hi:"पश्चिम बंगाल",ta:"மேற்கு வங்காளம்",kn:"ಪಶ್ಚಿಮ ಬಂಗಾಳ"},
"Punjab":{te:"పంజాబ్",hi:"पंजाब",ta:"பஞ்சாப்",kn:"ಪಂಜಾಬ್"},
"Haryana":{te:"హర్యానా",hi:"हरियाणा",ta:"ஹரியானா",kn:"ಹರಿಯಾಣ"},
"Chattisgarh":{te:"ఛత్తీస్‌గఢ్",hi:"छत्तीसगढ़",ta:"சத்தீஸ்கர்",kn:"ಛತ್ತೀಸ್‌ಗಢ"},
"Jharkhand":{te:"జార్ఖండ్",hi:"झारखंड",ta:"ஜார்கண்ட்",kn:"ಜಾರ್ಖಂಡ್"},
"Assam":{te:"అస్సాం",hi:"असम",ta:"அசாம்",kn:"ಅಸ್ಸಾಂ"},
"Uttarakhand":{te:"ఉత్తరాఖండ్",hi:"उत्तराखंड",ta:"உத்தராகண்ட்",kn:"ಉತ್ತರಾಖಂಡ"},
"Himachal Pradesh":{te:"హిమాచల్ ప్రదేశ్",hi:"हिमाचल प्रदेश",ta:"இமாச்சலப் பிரதேசம்",kn:"ಹಿಮಾಚಲ ಪ್ರದೇಶ"},
"Goa":{te:"గోవా",hi:"गोवा",ta:"கோவா",kn:"ಗೋವಾ"}
};
var DEFAULT=["Andhra Pradesh","Telangana","Tamil Nadu","Karnataka","NCT of Delhi","Maharashtra"];
var crop=(new URLSearchParams(location.search).get("crop")||"brinjal");
if(!CROPN[crop])crop="brinjal";
window.LM_SOURCE=crop;
var lang="te";
try{var sl=localStorage.getItem("crop_lang");if(sl&&UI[sl])lang=sl}catch(e){}
var data=null,status="loading",pickOpen=false,shown=null,chosen=null,pickOrder=null,pickDate=null,reqId=0;
try{chosen=JSON.parse(localStorage.getItem("crop_states")||"null")}catch(e){}
if(!Array.isArray(chosen))chosen=DEFAULT.slice();
if(!chosen.length)chosen=DEFAULT.slice();

function t(k){return (UI[lang]&&UI[lang][k])||UI.en[k]}
function loc(){return LOC[lang]||"en-IN"}
function cropName(){return CROPN[crop][lang]||CROPN[crop].en}
function enName(s){return s==="NCT of Delhi"?"Delhi":s}
function stName(s){var e=ST[s];if(lang==="en"||!e)return enName(s);return e[lang]||enName(s)}
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function fmt(n){return Number(n).toString()}
function when(u,short){if(!u)return"";var d=new Date(u);if(isNaN(d))return"";var o={day:"numeric",month:"short",hour:"numeric",minute:"2-digit",hour12:true,timeZone:"Asia/Kolkata"};if(!short)o.year="numeric";var s=d.toLocaleString(loc(),o);return lang==="en"?s.replace(/\bam\b/,"AM").replace(/\bpm\b/,"PM"):s}
function chg(c){if(c==null)return"";if(c>0)return'<span class="chg up">▲ ₹'+fmt(c)+'</span>';if(c<0)return'<span class="chg down">▼ ₹'+fmt(-c)+'</span>';return'<span class="chg same">'+esc(t("same"))+'</span>'}
function find(name){if(!data)return null;for(var i=0;i<data.states.length;i++)if(data.states[i].state===name)return data.states[i];return null}
function msg(x){return'<div class="msg">'+esc(x)+'</div>'}
function sortNames(a){return a.slice().sort(function(x,y){return stName(x).localeCompare(stName(y),loc())})}
function filt(root,sel,q,noId){var s=0;q=q.trim().toLowerCase();root.querySelectorAll(sel).forEach(function(el){var m=!q||el.getAttribute("data-k").indexOf(q)>-1;el.style.display=m?"":"none";if(m)s++});document.getElementById(noId).style.display=s?"none":"block"}

var DTX={
en:{date:"Date",natoday:"No prices yet for today",nod:"No prices for this day"},
te:{date:"తేదీ",natoday:"ఈరోజుకి ఇంకా ధరలు లేవు",nod:"ఈ తేదీకి ధరలు లేవు"},
hi:{date:"तारीख",natoday:"आज के भाव अभी नहीं आए",nod:"इस दिन के भाव नहीं हैं"},
ta:{date:"தேதி",natoday:"இன்றைய விலைகள் இன்னும் வரவில்லை",nod:"இந்த நாளுக்கு விலைகள் இல்லை"},
kn:{date:"ದಿನಾಂಕ",natoday:"ಇಂದಿನ ಬೆಲೆಗಳು ಇನ್ನೂ ಬಂದಿಲ್ಲ",nod:"ಈ ದಿನದ ಬೆಲೆಗಳಿಲ್ಲ"}
};
function d(k){return (DTX[lang]&&DTX[lang][k])||DTX.en[k]}
function todayIST(){return new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"})}
function dmy(x){return x.split("-").reverse().join("-")}
function dateText(){
  document.getElementById("dLbl").textContent=d("date");
  var dt=document.getElementById("dt");
  var td=(data&&data.today)||todayIST();
  dt.max=td;
  dt.value=pickDate||td;
}
function setText(){
  document.documentElement.lang=lang;
  document.getElementById("title").textContent=cropName()+" "+t("title");
  document.getElementById("sub").textContent=t("sub");
  document.title=cropName()+" "+t("title");
  document.getElementById("back").textContent=t("back");
  document.getElementById("pickBtn").textContent=pickOpen?t("done"):t("pick");
  document.getElementById("lang").value=lang;
  dateText();
  if(typeof socialText==="function")socialText();
}
function render(){
  var g=document.getElementById("grid");
  if(status==="loading"&&!data){g.innerHTML=msg(t("loading"));return}
  if(status==="error"&&!data){g.innerHTML=msg(t("fail"));return}
  if(!data)return;
  if(!data.date){g.innerHTML=msg(d(pickDate?"nod":"natoday"));return}
  g.innerHTML=sortNames(chosen).map(function(n){
    var s=find(n),sec=(lang==="en"?"":'<span class="en">'+esc(enName(n))+'</span>');
    if(!s)return'<button class="card nc" type="button"><div class="r1"><p class="te">'+esc(stName(n))+sec+'</p></div><p class="none">'+esc(t("none"))+'</p></button>';
    return'<button class="card" type="button" data-s="'+esc(n)+'"><div class="r1"><p class="te">'+esc(stName(n))+sec+'</p><p class="price">₹'+fmt(s.price)+' <small>'+esc(t("unit"))+'</small></p></div><div class="r2"><p class="sm">'+s.count+' '+esc(t("markets"))+' · '+when(s.updated,true)+'</p>'+chg(s.change)+'</div></button>'
  }).join("");
}
function buildOrder(){
  var names=chosen.slice();
  if(data)data.states.forEach(function(s){if(names.indexOf(s.state)<0)names.push(s.state)});
  DEFAULT.forEach(function(n){if(names.indexOf(n)<0)names.push(n)});
  var on=sortNames(names.filter(function(n){return chosen.indexOf(n)>-1}));
  var off=sortNames(names.filter(function(n){return chosen.indexOf(n)<0}));
  return on.concat(off);
}
function renderPicker(){
  var allOn=pickOrder.every(function(n){return chosen.indexOf(n)>-1});
  document.getElementById("picker").innerHTML='<input class="srch" id="pq" type="search" placeholder="'+esc(t("search"))+'" autocomplete="off"><div class="pl"><label><input type="checkbox" data-all="1"'+(allOn?" checked":"")+'><b>'+esc(t("all"))+'</b></label>'+pickOrder.map(function(n){
    var extra=(lang!=="en"&&ST[n])?'<span class="en">'+esc(enName(n))+'</span>':'';
    return'<label data-k="'+esc((stName(n)+" "+enName(n)).toLowerCase())+'"><input type="checkbox" data-n="'+esc(n)+'"'+(chosen.indexOf(n)>-1?" checked":"")+'><span>'+esc(stName(n))+extra+'</span></label>'}).join('')+'<div class="msg" id="pn" style="display:none">'+esc(t("nores"))+'</div></div>';
}
function save(){try{localStorage.setItem("crop_states",JSON.stringify(chosen))}catch(e){}}

document.getElementById("lang").addEventListener("change",function(){
  lang=this.value;
  try{localStorage.setItem("crop_lang",lang)}catch(e){}
  setText();render();
  if(pickOpen){pickOrder=buildOrder();renderPicker()}
  if(shown)openState(shown,false);
});
document.getElementById("picker").addEventListener("input",function(e){
  if(e.target.id==="pq")filt(this,"label[data-k]",e.target.value,"pn");
});
document.getElementById("picker").addEventListener("change",function(e){
  var boxes=this.querySelectorAll("input[data-n]");
  if(e.target.getAttribute("data-all")){
    if(e.target.checked){chosen=[];boxes.forEach(function(b){b.checked=true;chosen.push(b.getAttribute("data-n"))})}
    else{chosen=[DEFAULT[0]];boxes.forEach(function(b){b.checked=chosen.indexOf(b.getAttribute("data-n"))>-1})}
    save();return;
  }
  var n=e.target.getAttribute("data-n");if(!n)return;
  if(e.target.checked){if(chosen.indexOf(n)<0)chosen.push(n)}
  else{
    if(chosen.length<=1){e.target.checked=true;return}
    chosen=chosen.filter(function(x){return x!==n});
  }
  save();
  var a=this.querySelector("input[data-all]");
  if(a)a.checked=pickOrder.every(function(x){return chosen.indexOf(x)>-1});
});
document.getElementById("pickBtn").addEventListener("click",function(){
  pickOpen=!pickOpen;
  document.getElementById("picker").style.display=pickOpen?"block":"none";
  document.getElementById("grid").style.display=pickOpen?"none":"";
  if(pickOpen){pickOrder=buildOrder();renderPicker()}
  else{pickOrder=null;render();window.scrollTo(0,0)}
  setText();
});
document.getElementById("grid").addEventListener("click",function(e){
  var c=e.target.closest("[data-s]");if(c)openState(c.getAttribute("data-s"),true);
});
document.getElementById("detail").addEventListener("input",function(e){
  if(e.target.id==="mq")filt(this,"#mg .card",e.target.value,"mn");
});

function openState(n,push){
  var s=find(n);if(!s)return;shown=n;
  var ms=s.markets.slice().sort(function(a,b){return a.market.localeCompare(b.market,loc())});
  var h='<h2 class="dh">'+esc(cropName())+' · '+esc(stName(n))+(pickDate?' · '+esc(dmy(pickDate)):'')+'</h2>';
  h+='<input class="srch" id="mq" type="search" placeholder="'+esc(t("msearch"))+'" autocomplete="off"><div class="grid" id="mg">';
  h+=ms.map(function(m){
    return'<div class="card nc" data-k="'+esc(m.market.toLowerCase())+'"><div class="r1"><p class="te">'+esc(m.market)+'</p><p class="price">₹'+fmt(m.price)+' <small>'+esc(t("unit"))+'</small></p></div><div class="r2"><p class="mm">'+esc(t("min"))+' ₹'+fmt(m.min)+' · '+esc(t("max"))+' ₹'+fmt(m.max)+'</p>'+chg(m.change)+'</div><p class="upd">'+esc(t("updated"))+': '+when(m.updated)+'</p></div>'}).join("");
  h+='</div><div class="msg" id="mn" style="display:none">'+esc(t("nores"))+'</div>';
  document.getElementById("detail").innerHTML=h;
  document.getElementById("home").style.display="none";
  document.getElementById("detail").style.display="block";
  window.scrollTo(0,0);
  if(push)history.pushState({d:1},"");
}
function closeState(){shown=null;document.getElementById("detail").style.display="none";document.getElementById("home").style.display="block"}
window.addEventListener("popstate",closeState);
document.getElementById("back").addEventListener("click",function(e){
  if(shown){e.preventDefault();history.back()}
});

function load(){
  var my=++reqId;
  fetch(API+"/api/crops/"+crop+(pickDate?"?date="+pickDate:""),{cache:"no-store"}).then(function(r){if(!r.ok)throw new Error("bad");return r.json()}).then(function(j){
    if(my!==reqId)return;
    data=j;status="ok";dateText();render();
    var mq=document.getElementById("mq");
    if(shown&&!(mq&&mq.value))openState(shown,false);
  }).catch(function(){
    if(my!==reqId)return;
    if(!data){status="error";render()}
  });
}
document.getElementById("dt").addEventListener("change",function(){
  var v=this.value,td=(data&&data.today)||todayIST();
  if(!v||v>td)v=td;
  pickDate=(v===td)?null:v;
  if(shown)closeState();
  data=null;status="loading";render();load();
});
setText();render();load();
setInterval(function(){if(!document.hidden)load()},5*60*1000);
document.addEventListener("visibilitychange",function(){if(!document.hidden)load()});
</script>
<script src="market-auth.js"></script>
<script>
(function () {
  function store(k, v) {
    try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {}
    return null;
  }
  var vid = store("tm_vid");
  if (!vid) { vid = "v" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); store("tm_vid", vid); }

  function post(path) {
    var h = { "Content-Type": "application/json" };
    var tk = store("lm_token");
    if (tk) h.Authorization = "Bearer " + tk;
    return fetch("/api/tomato/" + path, {
      method: "POST", headers: h, body: JSON.stringify({ visitorId: vid, crop: crop })
    }).catch(function () {});
  }

  post("visit");

  var asks = 0;
  function ask() {
    if (store("lm_token") || asks >= 2) return;
    if (document.querySelector(".ma-gate.open")) return;
    asks++;
    window.requireLogin(function () { post("identify"); });
  }
  setTimeout(function () { ask(); setInterval(ask, 20000); }, 25000);

  if (store("lm_token")) post("identify");
})();
</script>
<script>
/* Like, comments and share (this crop only) */
var SOC={
en:{like:"Like",cm:"Comments",share:"Share",wa:"WhatsApp",copy:"Copy link",copied:"Link copied",write:"Write a comment...",post:"Post",none:"No comments yet",wait:"Please wait a little before the next comment",fail:"Could not post. Try again."},
te:{like:"లైక్",cm:"కామెంట్లు",share:"షేర్",wa:"వాట్సాప్",copy:"లింక్ కాపీ",copied:"లింక్ కాపీ అయింది",write:"కామెంట్ రాయండి...",post:"పోస్ట్",none:"ఇంకా కామెంట్లు లేవు",wait:"తర్వాతి కామెంట్ ముందు కొంచెం ఆగండి",fail:"పోస్ట్ కాలేదు. మళ్లీ ప్రయత్నించండి."},
hi:{like:"पसंद",cm:"टिप्पणियाँ",share:"शेयर",wa:"व्हाट्सऐप",copy:"लिंक कॉपी",copied:"लिंक कॉपी हो गया",write:"टिप्पणी लिखें...",post:"पोस्ट",none:"अभी कोई टिप्पणी नहीं",wait:"अगली टिप्पणी से पहले थोड़ा रुकें",fail:"पोस्ट नहीं हो सका। फिर कोशिश करें।"},
ta:{like:"விருப்பம்",cm:"கருத்துகள்",share:"பகிர்",wa:"வாட்ஸ்அப்",copy:"இணைப்பை நகலெடு",copied:"இணைப்பு நகலெடுக்கப்பட்டது",write:"கருத்தை எழுதுங்கள்...",post:"பதிவிடு",none:"இன்னும் கருத்துகள் இல்லை",wait:"அடுத்த கருத்துக்கு முன் சிறிது காத்திருங்கள்",fail:"பதிவிட முடியவில்லை. மீண்டும் முயற்சிக்கவும்."},
kn:{like:"ಇಷ್ಟ",cm:"ಕಾಮೆಂಟ್‌ಗಳು",share:"ಹಂಚಿ",wa:"ವಾಟ್ಸಾಪ್",copy:"ಲಿಂಕ್ ಕಾಪಿ",copied:"ಲಿಂಕ್ ಕಾಪಿ ಆಯಿತು",write:"ಕಾಮೆಂಟ್ ಬರೆಯಿರಿ...",post:"ಪೋಸ್ಟ್",none:"ಇನ್ನೂ ಕಾಮೆಂಟ್‌ಗಳಿಲ್ಲ",wait:"ಮುಂದಿನ ಕಾಮೆಂಟ್ ಮೊದಲು ಸ್ವಲ್ಪ ಕಾಯಿರಿ",fail:"ಪೋಸ್ಟ್ ಆಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ."}
};
(function(){
  function s(k){return (SOC[lang]&&SOC[lang][k])||SOC.en[k]}
  function $(id){return document.getElementById(id)}
  function store(k,v){try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v)}catch(e){}return null}
  var vid=store("tm_vid");
  if(!vid){vid="v"+Date.now().toString(36)+Math.random().toString(36).slice(2,10);store("tm_vid",vid)}
  var liked=false,rows=[],busy=false;

  function authHead(){var h={"Content-Type":"application/json"},tk=store("lm_token");if(tk)h.Authorization="Bearer "+tk;return h}
  function api(path,body){return fetch("/api/tomato/"+path,{method:"POST",headers:authHead(),body:JSON.stringify(body)}).then(function(r){return r.json().then(function(j){return{s:r.status,j:j}})})}
  function needLogin(cb){if(window.requireLogin)window.requireLogin(cb)}
  function myName(){
    try{var u=JSON.parse(store("lm_user")||"null");if(u&&(u.name||u.username))return String(u.name||u.username)}catch(e){}
    return store("lm_name")||"User";
  }
  function note(x){$("sMsg").textContent=x||""}
  function shareUrl(){return location.origin+location.pathname+"?crop="+crop}
  function shareText(){return cropName()+" "+t("title")}

  window.socialText=function(){
    $("sLikeT").textContent=s("like");
    $("sCmtT").textContent=s("cm");
    $("sShareT").textContent=s("share");
    $("sWa").textContent=s("wa");
    $("sCopy").textContent=s("copy");
    $("sTxt").placeholder=s("write");
    $("sPost").textContent=s("post");
    $("sWa").href="https://wa.me/?text="+encodeURIComponent(shareText()+" "+shareUrl());
    drawList();
  };
  function drawLike(n){
    $("sLike").className="sb"+(liked?" on":"");
    $("sLikeI").textContent=liked?"♥":"♡";
    if(n!==undefined)$("sLikeN").textContent=n;
  }
  function drawList(){
    $("sList").innerHTML=rows.length?rows.map(function(c){
      return'<div class="sc"><p class="sn">'+esc(c.user_name)+'<span>'+esc(when(c.created_at,true))+'</span></p><p class="st">'+esc(c.comment)+'</p></div>'
    }).join(""):'<p class="snone">'+esc(s("none"))+'</p>';
  }
  function loadSocial(){
    fetch("/api/tomato/social?crop="+encodeURIComponent(crop)+"&visitorId="+encodeURIComponent(vid),{cache:"no-store"})
      .then(function(r){return r.json()}).then(function(j){
        liked=!!j.liked;drawLike(j.likes);$("sCmtN").textContent=j.comments;
      }).catch(function(){});
    fetch("/api/tomato/comments?crop="+encodeURIComponent(crop),{cache:"no-store"})
      .then(function(r){return r.json()}).then(function(j){rows=j.rows||[];drawList()}).catch(function(){});
  }

  $("sLike").addEventListener("click",function(){
    api("like",{crop:crop,visitorId:vid}).then(function(r){
      if(r.j&&r.j.ok){liked=r.j.liked;drawLike(r.j.likes)}
    }).catch(function(){});
  });
  $("sCmt").addEventListener("click",function(){$("sTxt").focus()});

  $("sShare").addEventListener("click",function(){
    var p=$("sPanel");
    if(p.classList.contains("open")){p.classList.remove("open");return}
    if(!store("lm_token")){needLogin(function(){p.classList.add("open")});return}
    p.classList.add("open");
  });
  function countShare(){api("share",{crop:crop}).catch(function(){})}
  $("sWa").addEventListener("click",countShare);
  $("sCopy").addEventListener("click",function(){
    var u=shareUrl();
    function ok(){note(s("copied"));countShare()}
    if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(u).then(ok).catch(function(){window.prompt("",u)})}
    else{window.prompt("",u)}
  });

  function postComment(){
    if(busy)return;
    var txt=$("sTxt").value.trim();
    if(!txt)return;
    if(!store("lm_token")){needLogin(function(){});return}
    busy=true;note("");
    api("comments",{crop:crop,comment:txt,name:myName(),visitorId:vid}).then(function(r){
      busy=false;
      if(r.s===401){needLogin(function(){});return}
      if(r.s===429){note(s("wait"));return}
      if(r.j&&r.j.ok){$("sTxt").value="";loadSocial()}
      else note(s("fail"));
    }).catch(function(){busy=false;note(s("fail"))});
  }
  $("sPost").addEventListener("click",postComment);
  $("sTxt").addEventListener("focus",function(){if(!store("lm_token")){this.blur();needLogin(function(){$("sTxt").focus()})}});

  socialText();
  loadSocial();
  setInterval(function(){if(!document.hidden)loadSocial()},5*60*1000);
})();
</script>
</body>
</html>
