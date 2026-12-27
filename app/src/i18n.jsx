import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import { SW_EXTRA } from "./i18nSwExtra";

export const LANG_KEY = "bizdash_language";

// English is the source language; every Swahili value is keyed by the exact
// English text used in the app. Missing keys fall back to English.
const SW = {
  // Navigation
  Home: "Nyumbani",
  Log: "Andika",
  Stock: "Bidhaa",
  Debts: "Madeni",
  Receipts: "Risiti",
  Stats: "Takwimu",
  Settings: "Mipangilio",
  People: "Watu",
  "Activity log": "Kumbukumbu",
  "Main navigation": "Menyu kuu",

  // Common
  Loading: "Inapakia",
  "Loading...": "Inapakia...",
  Saving: "Inahifadhi",
  "Saving...": "Inahifadhi...",
  Save: "Hifadhi",
  Cancel: "Acha",
  Back: "Rudi",
  Close: "Funga",
  Edit: "Badilisha",
  Delete: "Futa",
  "Try again": "Jaribu tena",
  Refresh: "Pakia upya",
  Print: "Chapisha",
  Share: "Shiriki",
  View: "Ona",
  "Sync now": "Sawazisha sasa",
  "Syncing...": "Inasawazisha...",
  "Remove failed": "Ondoa zilizoshindwa",
  "Sign out": "Toka",
  "Not available": "Haipatikani",
  "No phone": "Hakuna simu",
  "No due date": "Hakuna tarehe ya mwisho",
  "No phone number": "Hakuna namba ya simu",
  Archived: "Imewekwa kando",
  Restore: "Rudisha",
  Archive: "Weka kando",
  "Show archived": "Onyesha zilizowekwa kando",
  "Hide archived": "Ficha zilizowekwa kando",
  Today: "Leo",
  Yesterday: "Jana",
  "TZS": "TZS",
  "Search": "Tafuta",
  English: "Kiingereza",
  Kiswahili: "Kiswahili",
  Language: "Lugha",
  "Choose your language": "Chagua lugha yako",
  "You can change this later in Settings.": "Unaweza kubadilisha baadaye kwenye Mipangilio.",
  Continue: "Endelea",

  // Splash / Auth / Onboarding
  "Record sales and expenses. See today's profit.":
    "Andika mauzo na matumizi. Ona faida ya leo.",
  "Track sales, expenses, stock and debts.":
    "Fuatilia mauzo, matumizi, bidhaa na madeni.",
  "Continue with Google": "Endelea na Google",
  "Opening Google...": "Inafungua Google...",
  "Couldn't start Google sign in. Try again.":
    "Haikuweza kuanza kuingia na Google. Jaribu tena.",
  "By continuing, you agree to our": "Kwa kuendelea, unakubali",
  "Terms": "Masharti",
  "and": "na",
  "Privacy Policy": "Sera ya Faragha",
  "Let's set up your business": "Hebu tuanze biashara yako",
  "Your name": "Jina lako",
  "Business name": "Jina la biashara",
  "Already have an account? Sign in": "Una akaunti tayari? Ingia",
  "Couldn't save your setup on this browser. Check privacy mode and try again.":
    "Haikuweza kuhifadhi usanidi kwenye kivinjari hiki. Angalia hali ya faragha na ujaribu tena.",
  "Choose your language first": "Chagua lugha yako kwanza",
  "Pick the language you want to use in BizDash. You can switch it later in Settings.":
    "Chagua lugha unayotaka kutumia kwenye BizDash. Unaweza kuibadilisha baadaye kwenye Mipangilio.",

  // Dashboard
  "Hi": "Habari",
  "Estimated profit today (sales minus recorded expenses)":
    "Faida ya leo (mauzo kutoa matumizi yaliyoandikwa)",
  Sales: "Mauzo",
  Expenses: "Matumizi",
  "Daily briefing": "Muhtasari wa leo",
  "Debt collected today": "Deni lililokusanywa leo",
  "Outstanding debts": "Madeni yaliyobaki",
  "Low-stock items": "Bidhaa zinazopungua",
  "Best seller today": "Kinachouzwa zaidi leo",
  "No product sales yet": "Hakuna mauzo ya bidhaa bado",
  "Payment methods today": "Njia za malipo leo",
  "No sales or expenses yet today": "Hakuna mauzo au matumizi leo bado",
  "Not recorded": "Haijaandikwa",
  "Net amount per method today (sales minus expenses).":
    "Kiasi halisi kwa kila njia leo (mauzo kutoa matumizi).",
  "Cash close": "Kufunga fedha za leo",
  "Counted cash": "Fedha zilizohesabiwa",
  "Expected cash": "Fedha zinazotarajiwa",
  "Difference": "Tofauti",
  Balanced: "Sawa",
  "Close again": "Funga tena",
  "Close today's cash": "Funga fedha za leo",
  "Cash movement today: {amount} (cash sales minus cash expenses).":
    "Mzunguko wa fedha leo: {amount} (mauzo ya fedha kutoa matumizi ya fedha).",
  "Recent activity": "Shughuli za hivi karibuni",
  "No transactions yet today. Log a sale or expense to see it here.":
    "Hakuna miamala leo bado. Andika mauzo au matumizi ili yonekane hapa.",
  "Sort by": "Panga kwa",
  Newest: "Mpya zaidi",
  "Highest amount": "Kiasi kikubwa",
  "Loading your transactions...": "Inapakia miamala yako...",
  "Opening cash (cash you started with)": "Fedha za kuanzia (ulizoanza nazo)",
  "Counted cash (cash in the till now)": "Fedha zilizohesabiwa (zilizopo sasa)",
  "Note (optional)": "Maelezo (hiari)",
  "Save day close": "Hifadhi kufunga siku",
  "Cash sales: {sales} · Cash expenses: {expenses}":
    "Mauzo ya fedha: {sales} · Matumizi ya fedha: {expenses}",
  "Showing saved data from this device. Connect to the internet to refresh.":
    "Unaona taarifa zilizohifadhiwa kwenye kifaa hiki. Unganisha mtandao ili kupakia upya.",
  "Sale": "Mauzo",
  "Expense": "Matumizi",

  // Plan / trial / premium
  "Current plan": "Kifurushi cha sasa",
  "Free tier": "Bure",
  Trial: "Majaribio",
  Premium: "Premium",
  "Free trial": "Majaribio ya bure",
  "Premium plan": "Kifurushi cha Premium",
  "Your 7-day free trial": "Majaribio yako ya bure ya siku 7",
  "{n}-day free trial": "Majaribio ya bure ya siku {n}",
  "{n} day(s) left in your free trial": "Siku {n} zimebaki kwenye majaribio yako ya bure",
  "Trial ends on {date}": "Majaribio yanaisha {date}",
  "Your free trial has ended": "Majaribio yako ya bure yameisha",
  "Your trial ended on {date}. Upgrade to unlock Debts, Receipts, Invoices, Stats and AI.":
    "Majaribio yako yaliisha {date}. Lipia Premium ili kufungua Madeni, Risiti, Ankara, Takwimu na AI.",
  "Upgrade to Premium": "Lipia Premium",
  "Upgrade to keep Premium features": "Lipia ili kuendelea na vipengele vya Premium",
  "Expires in {n} day(s)": "Inaisha baada ya siku {n}",
  "Expires on {date}": "Inaisha {date}",
  "Your subscription expires soon — renew below to stay on Premium.":
    "Kifurushi chako kinakaribia kuisha — lipia tena hapa chini ili ubaki kwenye Premium.",
  "Your subscription expires in {n} day(s). Renew below to keep Premium features.":
    "Kifurushi chako kinaisha baada ya siku {n}. Lipia tena hapa chini ili uendelee na vipengele vya Premium.",
  "Includes: Debts, Receipts, Invoices, full Stats, AI insights and offline mode for every feature.":
    "Kinajumuisha: Madeni, Risiti, Ankara, Takwimu kamili, ushauri wa AI na hali ya nje ya mtandao kwa vipengele vyote.",
  "During your trial you can use every Premium feature free.":
    "Katika kipindi cha majaribio unaweza kutumia vipengele vyote vya Premium bure.",
  "After the 7-day trial, Debts, Receipts, Invoices, Stats and AI need Premium.":
    "Baada ya majaribio ya siku 7, Madeni, Risiti, Ankara, Takwimu na AI vinahitaji Premium.",
  "Start a 7-day free trial": "Anza majaribio ya bure ya siku 7",
  "{feature} is a Premium feature": "{feature} ni kipengele cha Premium",
  "Receipts & invoices": "Risiti na Ankara",
  "Full stats & reports": "Takwimu kamili na ripoti",
  "AI business insights": "Ushauri wa AI kwa biashara",
  "Customer, supplier & staff records": "Taarifa za wateja, wasambazaji na wafanyakazi",
  "What you get with Premium": "Unachopata na Premium",
  "Your trial has ended. Upgrade to keep using this feature.":
    "Majaribio yako yameisha. Lipia ili kuendelea kutumia kipengele hiki.",
  "Upgrade in Settings to unlock this feature.":
    "Lipia kwenye Mipangilio ili kufungua kipengele hiki.",
  "Unlock Premium": "Fungua Premium",
  "Pick a plan": "Chagua kifurushi",
  "Send {price} to {number} ({name}), then notify me:":
    "Tuma {price} kwa {number} ({name}), kisha unijulishe:",
  "I've Paid — WhatsApp": "Nimelipa — WhatsApp",
  "I've Paid — SMS": "Nimelipa — SMS",
  "Call Braxton": "Piga simu kwa Braxton",
  "How do I upgrade to Premium?": "Nalipiaje kupata Premium?",
  "Pick a plan at the top of Settings. Pay to the HaloPesa number shown, then send proof on WhatsApp, SMS or call.":
    "Chagua kifurushi sehemu ya juu ya Mipangilio. Tuma fedha kwenye namba ya HaloPesa inayoonekana, kisha tuma uthibitisho kwa WhatsApp, SMS au piga simu.",
  "What currency does BizDash use?": "BizDash inatumia sarafu gani?",
  "BizDash shows all amounts in TZS.": "BizDash inaonyesha kiasi chote kwa TZS.",
  "How long does it take to activate Premium?": "Inachukua muda gani Premium kuanza kutumika?",
  "Usually a few hours after you send proof of payment.":
    "Kawaida masaa machache baada ya kutuma uthibitisho wa malipo.",
  "Can I download my data?": "Naweza kupakua taarifa zangu?",
  "Yes. Use Data & backup in Settings to download a CSV of sales or a full JSON backup. Keep the file private — it contains your sales and customer details.":
    "Ndiyo. Tumia Taarifa na nakala rudufu katika Mipangilio kupakua CSV ya mauzo au nakala rudufu kamili ya JSON. Usishiriki faili — ina mauzo yako na taarifa za wateja.",

  // Log
  "Log a transaction": "Andika muamala",
  "When": "Lini",
  "Payment method": "Njia ya malipo",
  "Link to a product (optional)": "Unganisha na bidhaa (hiari)",
  "No products yet. Add items in Stock to link sales.":
    "Hakuna bidhaa bado. Ongeza bidhaa kwenye Bidhaa ili kuunganisha mauzo.",
  "Save transaction": "Hifadhi muamala",
  "Sale logged": "Mauzo yameandikwa",
  "Expense logged": "Matumizi yameandikwa",
  "Saved offline — it will sync when internet returns":
    "Imehifadhiwa bila mtandao — itasawazisha mtandao unaporejea",
  "You are offline. Sales and expenses are saved on this device and sync when internet returns.":
    "Uko bila mtandao. Mauzo na matumizi yanahifadhiwa kwenye kifaa hiki na kusawazisha mtandao unaporejea.",
  "Some offline entries are waiting to sync.":
    "Baadhi ya maingizo ya bila mtandao yanasubiri kusawazisha.",
  "Enter an amount greater than 0": "Weka kiasi kikubwa kuliko 0",
  "Choose a valid date and time": "Chagua tarehe na muda sahihi",
  "Quantity must be a whole number of 1 or more":
    "Idadi lazima iwe namba kamili ya 1 au zaidi",
  "Not enough stock for this sale": "Bidhaa hazitoshi kwa mauzo haya",
  "Offline": "Bila mtandao",
  "Internet needed": "Internet inahitajika",
  "Log a sale or expense": "Andika mauzo au matumizi",
  "Offline mode for free accounts works only for logging sales and expenses. Premium unlocks offline for every feature.":
    "Akaunti ya bure inaweza kuandika mauzo na matumizi bila mtandao tu. Premium inafungua hali ya bila mtandao kwa vipengele vyote.",
  "Go to Log": "Nenda kwenye Andika",
  "You are offline": "Uko bila mtandao",
  "This screen needs internet until you upgrade to Premium. Free accounts can log sales and expenses offline.":
    "Skrini hii inahitaji internet hadi ulipie Premium. Akaunti ya bure inaweza kuandika mauzo na matumizi bila mtandao.",

  // Stock
  "Add product": "Ongeza bidhaa",
  "Edit product": "Badilisha bidhaa",
  "Product name": "Jina la bidhaa",
  "Price (TZS)": "Bei (TZS)",
  "Low-stock alert at": "Onyo la bidhaa zinapopungua kwa",
  "Save product": "Hifadhi bidhaa",
  "Save changes": "Hifadhi mabadiliko",
  "Product added": "Bidhaa imeongezwa",
  "Product updated": "Bidhaa imebadilishwa",
  "Product deleted": "Bidhaa imefutwa",
  "Reorder suggestions": "Pendekezo la kuagiza tena",
  "Suggested from the last 30 days of sales. Adjust before ordering.":
    "Inatokana na mauzo ya siku 30 zilizopita. Badilisha kabla ya kuagiza.",
  "Free accounts can save 10 products. Premium removes this limit.":
    "Akaunti za bure zinaweza kuweka bidhaa 10. Premium inaondoa kikomo hiki.",
  "{n} of 10 products used": "Bidhaa {n} kati ya 10 zimetumika",
  "No products yet. Tap + to add your first item.":
    "Hakuna bidhaa bado. Gusa + kuongeza bidhaa ya kwanza.",
  "Name": "Jina",
  "Stock (low to high)": "Bidhaa (ndogo hadi kubwa)",
  "Price (low to high)": "Bei (ndogo hadi kubwa)",
  "in stock": "zipo",
  "left — low stock": "zimebaki — bidhaa zinapungua",
  "Order {n}": "Agiza {n}",

  // Debts / People
  "Outstanding": "Zilizobaki",
  "Overdue": "Zimechelewa",
  "Unpaid": "Hazijalipwa",
  "Part-paid": "Zimelipwa kwa sehemu",
  "Paid": "Zimelipwa",
  "Customers who owe you": "Wateja wanaodai",
  "Record a debt": "Andika deni",
  "Record payment": "Rekodi malipo",
  "History": "Historia",
  "Hide history": "Ficha historia",
  "WhatsApp reminder": "Kumbusho la WhatsApp",
  "Customer name": "Jina la mteja",
  "Amount owed (TZS)": "Kiasi kinachodaiwa (TZS)",
  "Reason or reference (optional)": "Sababu au maelezo (hiari)",
  "Due date (optional)": "Tarehe ya mwisho (hiari)",
  "Save debt": "Hifadhi deni",
  "Amount paid (TZS)": "Kiasi kilicholipwa (TZS)",
  "Date paid": "Tarehe ya malipo",
  "Save payment": "Hifadhi malipo",
  "Debt recorded": "Deni limeandikwa",
  "Payment recorded": "Malipo yameandikwa",
  "Debt deleted": "Deni limefutwa",
  "Debt summary": "Muhtasari wa madeni",
  "Debt payments are tracked here only — they never change your sales or expense totals.":
    "Malipo ya madeni yanaonekana hapa tu — hayabadilishi mauzo wala matumizi.",
  "No debts recorded yet. Tap + to record money a customer owes you.":
    "Hakuna madeni bado. Gusa + kuandika fedha anazodaiwa na mteja.",
  "Nothing to show in this view.": "Hakuna kitu hapa.",
  "Show": "Onyesha",
  "All": "Zote",
  "Still owes {balance} of {principal}.": "Bado anadaiwa {balance} kati ya {principal}.",
  "Customers": "Wateja",
  "Suppliers": "Wasambazaji",
  "Staff": "Wafanyakazi",
  "Add customer": "Ongeza mteja",
  "Add supplier": "Ongeza msambazaji",
  "Bills": "Bili",
  "Add bill": "Ongeza ankara",
  "Save bill": "Hifadhi ankara",
  "Customers & suppliers": "Wateja na wasambazaji",
  "People could not load right now. Please try again later. If it continues, contact support.":
    "Watu hawakuweza kupakia sasa. Jaribu tena baadaye. Kama tatizo linaendelea, wasiliana na usaidizi.",

  // Receipts / invoices
  "Sales receipts": "Risiti za mauzo",
  "Invoices": "Ankara",
  "New invoice": "Ankara mpya",
  "Receipt preview": "Onyesho la risiti",
  "Save invoice": "Hifadhi ankara",
  "Invoice saved": "Ankara imehifadhiwa",
  "Invoice marked paid": "Ankara imewekwa kama imelipwa",
  "Invoice deleted": "Ankara imefutwa",
  "Mark paid": "Weka kama imelipwa",
  "Delete invoice": "Futa ankara",
  "No invoices yet. Tap New invoice to create one.":
    "Hakuna ankara bado. Gusa ankara mpya kutengeneza.",
  "No sales logged yet. Log a sale to generate a receipt.":
    "Hakuna mauzo bado. Andika mauzo ili kutengeneza risiti.",
  "Invoices could not load right now. Please try again later.":
    "Ankara hazikuweza kupakia sasa. Jaribu tena baadaye.",
  "Items": "Bidhaa",
  "Add item": "Ongeza bidhaa",
  "Remove": "Ondoa",
  "Customer": "Mteja",
  "Customer phone (optional)": "Simu ya mteja (hiari)",
  "Description": "Maelezo",
  "Qty": "Idadi",
  "Total": "Jumla",
  "Receipt #{n}": "Risiti #{n}",
  "Invoice #{n}": "Ankara #{n}",
  "Mixed": "Mchanganyiko",

  // Stats
  "This week": "Wiki hii",
  "Total Sales": "Jumla ya mauzo",
  "Total Expenses": "Jumla ya matumizi",
  "Estimated profit (sales − expenses)": "Faida (mauzo − matumizi)",
  "Best sellers": "Zinazouzwa zaidi",
  "Daily trend": "Mwenendo wa kila siku",
  "No sales yet this week. Log a transaction to see trends here.":
    "Hakuna mauzo wiki hii bado. Andika muamala kuona mwenendo hapa.",
  "No product sales yet this week.": "Hakuna mauzo ya bidhaa wiki hii bado.",
  "Weekly profit, best-selling products and a 7-day trend are part of Premium.":
    "Faida ya wiki, bidhaa zinazouzwa zaidi na mwenendo wa siku 7 ni sehemu ya Premium.",
  "Cost of goods sold is not tracked yet, so this is sales minus recorded expenses.":
    "Gharama ya bidhaa zilizouzwa haifuatiliwi bado, kwa hiyo hii ni mauzo kutoa matumizi yaliyoandikwa.",
  "sold": "zimeuzwa",
  "Overview": "Muhtasari",
  "Last 7 days": "Siku 7 zilizopita",
  "Last 30 days": "Siku 30 zilizopita",
  "Last 90 days": "Siku 90 zilizopita",
  "Profit": "Faida",
  "Profit margin": "Faida (%)",
  "Average daily profit": "Wastani wa faida kwa siku",
  "Best day": "Siku nzuri zaidi",
  "Sales vs expenses": "Mauzo dhidi ya matumizi",
  "Top products": "Bidhaa zinazouzwa zaidi",
  "Payment methods": "Njia za malipo",
  "No product sales in this period.": "Hakuna mauzo ya bidhaa katika kipindi hiki.",
  "No transactions in this period.": "Hakuna miamala katika kipindi hiki.",
  "vs previous period": "dhidi ya kipindi kilichopita",
  "No previous data": "Hakuna taarifa ya awali",
  "New": "Mpya",
  "This period": "Kipindi hiki",
  "AI insights": "Ushauri wa AI",
  "AI business advisor": "AI msaidizi wa biashara",
  "Generate insights": "Tengeneza ushauri",
  "Generating...": "Inatengeneza...",
  "Ask a question about your business": "Uliza swali kuhusu biashara yako",
  "Ask AI": "Uliza AI",
  "Thinking...": "Inafikiri...",
  "The AI has read your sales, expenses, stock and top products for the selected period and gives short, practical advice.":
    "AI imeangalia mauzo, matumizi, bidhaa na bidhaa zinazouzwa zaidi kwa kipindi ulichochagua na inatoa ushauri mfupi.",
  "AI advisor is not available right now. Please try again later.":
    "AI msaidizi haipatikani sasa. Jaribu tena baadaye.",
  "You need internet for AI insights.":     "Unahitaji internet kwa ushauri wa AI.",
  "AI could not answer right now. Try again.": "AI haikuweza kujibu sasa. Jaribu tena.",
  "AI looks at your sales, expenses, profit and top products for the selected period and gives short, practical advice.":
    "AI inaangalia mauzo, matumizi, faida na bidhaa zinazouzwa zaidi kwa kipindi ulichochagua na inatoa ushauri mfupi.",
  "AI is reading your numbers...": "AI inaangalia namba zako...",
  "AI summary": "Muhtasari wa AI",
  "AI answer": "Jibu la AI",
  Copy: "Nakili",
  Copied: "Imenakiliwa",
  "Quick questions": "Maswali ya haraka",
  "What should I restock?": "Niweke bidhaa gani tena?",
  "How can I raise profit?": "Niongeze faida vipi?",
  "Where am I losing money?": "Ninatapua wapi pesa?",
  "e.g. What should I restock?": "mf. Niweke bidhaa gani tena?",
  "Weekly report": "Ripoti ya wiki",
  "No data": "Hakuna taarifa",

  // Settings
  "Profile": "Wasifu",
  "Business": "Biashara",
  "Currency": "Fedha",
  "Data & backup": "Taarifa na nakala rudufu",
  "Support": "Usaidizi",
  "Help center": "Msaada",
  "Chat with us on WhatsApp": "Ongea nasi kwenye WhatsApp",
  "Delete my account": "Futa akaunti yangu",
  "Download a copy of your business data. Keep the file private — it contains your sales and customer details.":
    "Pakua copy ya taarifa ya biashara yako. Usishiriki faili — ina mauzo na taarifa za wateja.",
  "Export sales (CSV)": "Pakua mauzo (CSV)",
  "Download backup (JSON)": "Pakua nakala rudufu (JSON)",
  "Preparing...": "Inatayarisha...",
  "Push notifications": "Arifa za papo kwa papo",
  "Get reminders on this device when your trial or Premium is about to end.":
    "Pata kumbusho kwenye kifaa hiki wakati majaribio au Premium yako yanakaribia kuisha.",
  "Enable push notifications": "Washa arifa za papo kwa papo",
  "Turn off push notifications": "Zima arifa za papo kwa papo",
  "Push notifications are on for this device.": "Arifa za papo kwa papo zimewashwa kwa kifaa hiki.",
  "Push notifications are blocked in your browser settings.":
    "Arifa za papo kwa papo zimezuiwa kwenye mipangilio ya kivinjari chako.",
  "This browser does not support push notifications.":
    "Kivinjari hiki hakikubali arifa za papo kwa papo.",
  "Push notifications are not available right now. Please try again later.":
    "Arifa za papo kwa papo hazipatikani sasa. Jaribu tena baadaye.",
  "App tour": "Ziara ya programu",
  "Show app tour again": "Onyesha ziara ya programu tena",
  "Learn where every feature is.": "Jifunze kila kipengele kiko wapi.",
  "Coming soon": "Inakuja hivi karibuni",
  "Couldn't save name — try again": "Haikuweza kuhifadhi jina — jaribu tena",
  "Name saved": "Jina limehifadhiwa",
  "Couldn't save business profile — try again": "Haikuweza kuhifadhi wasifu ya biashara — jaribu tena",
  "Business profile updated": "Taarifa za biashara zimebadilishwa",
  "Add your name": "Ongeza jina lako",
  "Edit business": "Badilisha biashara",
  "Couldn't sign out — try again": "Haikuweza kutoka — jaribu tena",
  "Sales CSV downloaded": "CSV ya mauzo imepakuliwa",
  "Backup downloaded": "Nakala rudufu imepakuliwa",
  "Couldn't export sales — try again": "Haikuweza kupakua mauzo — jaribu tena",
  "Couldn't download the backup — try again": "Haikuweza kupakua nakala rudufu — jaribu tena",
  "Your business isn't set up yet. Finish setup to manage settings.":
    "Biashara yako haijasanidiwa bado. Maliza usanidi ili kubadilisha mipangilio.",
  "Your business isn't set up yet. Finish setup to see weekly stats.":
    "Biashara yako haijasanidiwa bado. Maliza usanidi kuona takwimu.",
  "Your business isn't set up yet. Finish setup to add products.":
    "Biashara yako haijasanidiwa bado. Maliza usanidi kuongeza bidhaa.",
  "Your business isn't set up yet. Finish setup to start tracking debts.":
    "Biashara yako haijasanidiwa bado. Maliza usanidi kuanza kufuatilia madeni.",
  "Your business isn't set up yet. Finish setup to show receipts.":
    "Biashara yako haijasanidiwa bado. Maliza usanidi kuonyesha risiti.",
  "Your business isn't set up yet. Finish setup to manage people.":
    "Biashara yako haijasanidiwa bado. Maliza usanidi kudhibiti watu.",
  "Your business isn't set up yet. Finish setup to share receipts.":
    "Biashara yako haijasanidiwa bado. Maliza usanidi kushiriki risiti.",

  // Notifications / bell
  "Notifications": "Arifa",
  "No notifications yet": "Hakuna arifa bado",
  "Mark all read": "Zote zimesomwa",
  "Clear all": "Futa zote",
  "Couldn't load notifications.": "Haikuweza kupakia arifa.",

  // Tour
  "Welcome to BizDash": "Karibu BizDash",
  "This quick tour shows you where everything is. It takes 30 seconds.":
    "Ziara hii fupi inakuonyesha kila kitu kiko wapi. Inachukua sekunde 30.",
  "Start tour": "Anza ziara",
  "Skip": "Ruka",
  "Skip tour": "Ruka ziara",
  "Next": "Endelea",
  "Done": "Maliza",
  "Step {n} of {m}": "Hatua {n} ya {m}",
  "Navigation": "Menyu",
  "Move between Home, Log, Stock, Debts, Receipts, Stats and Settings from here.":
    "Tembea kati ya Nyumbani, Andika, Bidhaa, Madeni, Risiti, Takwimu na Mipangilio kuanzia hapa.",
  "Today's profit": "Faida ya leo",
  "See today's profit, sales and expenses at a glance.":
    "Ona faida ya leo, mauzo na matumizi kwa haraka.",
  "Log sales and expenses": "Andika mauzo na matumizi",
  "Record a sale or expense in seconds. Sales and expenses also work offline.":
    "Andika mauzo au matumizi kwa sekunde chache. Mauzo na matumizi yanafanya kazi hata bila mtandao.",
  "Stock and low-stock alerts": "Bidhaa na onyo la bidhaa zinapungua",
  "Add products, set prices and see what needs reordering.":
    "Ongeza bidhaa, weka bei na uone zinazohitaji kuagizwa tena.",
  "Premium features": "Vipengele vya Premium",
  "Debts, Receipts, Invoices, Stats and AI are Premium. You have a 7-day free trial that starts when you join.":
    "Madeni, Risiti, ankara, Takwimu na AI ni Premium. Una majaribio ya bure ya siku 7 inayoanza unapojiunga.",
  "Settings and help": "Mipangilio na msaada",
  "Change language, manage your plan, turn on push notifications and replay this tour here.":
    "Badilisha lugha, badilisha kifurushi chako, washa arifa za papo kwa papo na uone ziara hii tena hapa.",

  "Active": "Inatumika",
  "Expired": "Imeisha",
  "Free": "Bure",
  "Plan": "Kifurushi",
};

Object.assign(SW, SW_EXTRA);

const I18nContext = createContext({
  lang: "en",
  hasChosen: false,
  setLanguage: () => {},
  t: (text) => text,
});

export function LanguageProvider({ children }) {
  const [lang, setLang] = useState(() => {
    try {
      return localStorage.getItem(LANG_KEY) || "";
    } catch (error) {
      console.error(error);
      return "";
    }
  });

  useEffect(() => {
    try {
      document.documentElement.lang = lang === "sw" ? "sw" : "en";
    } catch (error) {
      console.error(error);
    }
  }, [lang]);

  const setLanguage = useCallback((next) => {
    const value = next === "sw" ? "sw" : "en";
    try {
      localStorage.setItem(LANG_KEY, value);
    } catch (error) {
      console.error(error);
    }
    setLang(value);
  }, []);

  const t = useCallback(
    (text, vars) => {
      let out = lang === "sw" && SW[text] ? SW[text] : text;
      if (vars) {
        Object.keys(vars).forEach((key) => {
          out = out.replace(
            new RegExp("\\{" + key + "\\}", "g"),
            String(vars[key]),
          );
        });
      }
      return out;
    },
    [lang],
  );

  const value = useMemo(
    () => ({ lang: lang || "en", hasChosen: Boolean(lang), setLanguage, t }),
    [lang, setLanguage, t],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useI18n() {
  return useContext(I18nContext);
}

// eslint-disable-next-line react-refresh/only-export-components
export function useT() {
  return useContext(I18nContext).t;
}
