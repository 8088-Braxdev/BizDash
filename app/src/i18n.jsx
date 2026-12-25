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
  "Sync now": "Sync sasa",
  "Syncing...": "Inasync...",
  "Remove failed": "Ondoa zilizokwama",
  "Sign out": "Toka",
  "Not available": "Haipatikani",
  "No phone": "Hakuna simu",
  "No due date": "Hakuna tarehe ya mwisho",
  "No phone number": "Hakuna namba ya simu",
  Archived: "Ime-archive",
  Restore: "Rudisha",
  Archive: "Archive",
  "Show archived": "Onyesha zilizo-archive",
  "Hide archived": "Ficha zilizo-archive",
  Today: "Leo",
  Yesterday: "Jana",
  "TZS": "TZS",
  "Search": "Tafuta",
  English: "Kiingereza",
  Kiswahili: "Kiswahili",
  Language: "Lugha",
  "Choose your language": "Chagua lugha yako",
  "You can change this later in Settings.": "Unaweza kubadilisha baadaye kwenye Settings.",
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
    "Haikuweza kuhifadhi settings kwenye browser hii. Angalia private mode na ujaribu tena.",
  "Choose your language first": "Chagua lugha yako kwanza",
  "Pick the language you want to use in BizDash. You can switch it later in Settings.":
    "Chagua lugha unayotaka kutumia kwenye BizDash. Unaweza kuibadilisha baadaye kwenye Settings.",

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
    "Cash movement leo: {amount} (mauzo ya fedha kutoa matumizi ya fedha).",
  "Recent activity": "Shughuli za hivi karibuni",
  "No transactions yet today. Log a sale or expense to see it here.":
    "Hakuna transactions leo bado. Andika mauzo au matumizi ili yonekane hapa.",
  "Sort by": "Panga kwa",
  Newest: "Mpya zaidi",
  "Highest amount": "Kiasi kikubwa",
  "Loading your transactions...": "Inapakia transactions yako...",
  "Opening cash (cash you started with)": "Fedha za kuanzia (ulizoanza nazo)",
  "Counted cash (cash in the till now)": "Fedha zilizohesabiwa (zilizopo sasa)",
  "Note (optional)": "Maelezo (hiari)",
  "Save day close": "Hifadhi kufunga siku",
  "Cash sales: {sales} · Cash expenses: {expenses}":
    "Mauzo ya fedha: {sales} · Matumizi ya fedha: {expenses}",
  "Showing saved data from this device. Connect to the internet to refresh.":
    "Unaona data iliyohifadhiwa kwenye kifaa hiki. Unganisha internet kupakia upya.",
  "Sale": "Mauzo",
  "Expense": "Matumizi",

  // Plan / trial / premium
  "Current plan": "Plan ya sasa",
  "Free tier": "Bure",
  Trial: "Trial",
  Premium: "Premium",
  "Free trial": "Trial ya bure",
  "Premium plan": "Plan ya Premium",
  "Your 7-day free trial": "Trial yako ya bure ya siku 7",
  "{n} day(s) left in your free trial": "Siku {n} zimebaki kwenye trial yako ya bure",
  "Trial ends on {date}": "Trial linaisha {date}",
  "Your free trial has ended": "Trial yako ya bure limeisha",
  "Your trial ended on {date}. Upgrade to unlock Debts, Receipts, Invoices, Stats and AI.":
    "Trial yako iliisha {date}. Lipia Premium kufungua Madeni, Risiti, Invoice, Stats na AI.",
  "Upgrade to Premium": "Lipia Premium",
  "Upgrade to keep Premium features": "Lipia kuendelea na Premium",
  "Expires in {n} day(s)": "Inaisha baada ya siku {n}",
  "Expires on {date}": "Inaisha {date}",
  "Your subscription expires soon — renew below to stay on Premium.":
    "Subscription yako unakaribia kuisha — lipia upya hapa chini ili ubaki kwenye Premium.",
  "Your subscription expires in {n} day(s). Renew below to keep Premium features.":
    "Subscription yako inaisha baada ya siku {n}. Lipia tena hapa chini ili uendelee na Premium.",
  "Includes: Debts, Receipts, Invoices, full Stats, AI insights and offline mode for every feature.":
    "Ina: Madeni, Risiti, Invoice, Stats kamili, AI na matumizi ya offline kwa features zote.",
  "During your trial you can use every Premium feature free.":
    "Wakati wa trial unaweza kutumia features zote za Premium bure.",
  "After the 7-day trial, Debts, Receipts, Invoices, Stats and AI need Premium.":
    "Baada ya siku 7 za trial, Madeni, Risiti, Invoice, Stats na AI zinahitaji Premium.",
  "Start a 7-day free trial": "Anza trial ya bure ya siku 7",
  "{feature} is a Premium feature": "{feature} ni feature ya Premium",
  "Receipts & invoices": "Risiti na Invoice",
  "Full stats & reports": "Stats kamili na ripoti",
  "AI business insights": "AI insights kwa biashara",
  "Customer, supplier & staff records": "Taarifa za wateja, suppliers na staff",
  "What you get with Premium": "Unachopata na Premium",
  "Your trial has ended. Upgrade to keep using this feature.":
    "Trial yako imeisha. Lipia ili kuendelea kutumia feature hii.",
  "Upgrade in Settings to unlock this feature.":
    "Lipia kwenye Settings kufungua feature hii.",
  "Unlock Premium": "Fungua Premium",
  "Pick a plan": "Chagua plan",
  "Send {price} to {number} ({name}), then notify me:":
    "Tuma {price} kwa {number} ({name}), kisha unijulishe:",
  "I've Paid — WhatsApp": "Nimelipa — WhatsApp",
  "I've Paid — SMS": "Nimelipa — SMS",
  "Call Braxton": "Piga simu kwa Braxton",
  "How do I upgrade to Premium?": "Nalipiaje Premium?",
  "Pick a plan at the top of Settings. Pay to the HaloPesa number shown, then send proof on WhatsApp, SMS or call.":
    "Chagua plan sehemu ya juu ya Settings. Tuma fedha kwenye namba ya HaloPesa inayoonekana, kisha tuma uthibitisho kwa WhatsApp, SMS au piga simu.",
  "What currency does BizDash use?": "BizDash inatumia fedha gani?",
  "BizDash shows all amounts in TZS.": "BizDash inaonyesha kiasi kote kwa TZS.",
  "How long does it take to activate Premium?": "Inachukua muda gani kuwasha Premium?",
  "Usually a few hours after you send proof of payment.":
    "Kawaida masaa machache baada ya kutuma uthibitisho wa malipo.",
  "Can I download my data?": "Naweza kupakua data zangu?",
  "Yes. Use Data & backup in Settings to download a CSV of sales or a full JSON backup. Keep the file private — it contains your sales and customer details.":
    "Ndiyo. Tumia Data na backup kwenye Settings kupakua CSV ya mauzo au backup kamili ya JSON. Usishiriki faili — ina mauzo yako na taarifa za wateja.",

  // Log
  "Log a transaction": "Andika transaction",
  "When": "Lini",
  "Payment method": "Njia ya malipo",
  "Link to a product (optional)": "Unganisha na bidhaa (hiari)",
  "No products yet. Add items in Stock to link sales.":
    "Hakuna bidhaa bado. Ongeza bidhaa kwenye Bidhaa ili kuunganisha mauzo.",
  "Save transaction": "Hifadhi transaction",
  "Sale logged": "Mauzo yameandikwa",
  "Expense logged": "Matumizi yameandikwa",
  "Saved offline — it will sync when internet returns":
    "Imehifadhiwa offline — itasync internet ukirudi",
  "You are offline. Sales and expenses are saved on this device and sync when internet returns.":
    "Uko offline. Mauzo na matumizi yanahifadhiwa kwenye kifaa hiki na kusync internet ukirudi.",
  "Some offline entries are waiting to sync.":
    "Baadhi ya maingizo ya offline yanasubiri kusync.",
  "Enter an amount greater than 0": "Weka kiasi kikubwa kuliko 0",
  "Choose a valid date and time": "Chagua tarehe na muda sahihi",
  "Quantity must be a whole number of 1 or more":
    "Idadi lazima iwe namba kamili ya 1 au zaidi",
  "Not enough stock for this sale": "Stock haitoshi kwa sale hii",
  "Offline": "Offline",
  "Internet needed": "Internet inahitajika",
  "Log a sale or expense": "Andika mauzo au matumizi",
  "Offline mode for free accounts works only for logging sales and expenses. Premium unlocks offline for every feature.":
    "Kwa akaunti ya bure, offline inafanya kazi kwa kuandika mauzo na matumizi tu. Premium inafungua offline kwa features zote.",
  "Go to Log": "Nenda kwenye Andika",
  "You are offline": "Uko offline",
  "This screen needs internet until you upgrade to Premium. Free accounts can log sales and expenses offline.":
    "Skrini hii inahitaji internet hadi ulipie Premium. Akaunti ya bure inaweza kuandika mauzo na matumizi offline.",

  // Stock
  "Add product": "Ongeza bidhaa",
  "Edit product": "Badilisha bidhaa",
  "Product name": "Jina la bidhaa",
  "Price (TZS)": "Bei (TZS)",
  "Low-stock alert at": "Onyo la stock ndogo kwa",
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
  "left — low stock": "zimebaki — stock ndogo",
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
  "Suppliers": "Suppliers",
  "Staff": "Staff",
  "Add customer": "Ongeza mteja",
  "Add supplier": "Ongeza supplier",
  "Bills": "Invoice za suppliers",
  "Add bill": "Ongeza invoice",
  "Save bill": "Hifadhi invoice",
  "Customers & suppliers": "Wateja na suppliers",
  "People setup is incomplete. Run the latest database migration, then try again.":
    "Settings ya Watu haijakamilika. Run migration mpya ya database, kisha ujaribu tena.",

  // Receipts / invoices
  "Sales receipts": "Risiti za mauzo",
  "Invoices": "Invoice",
  "New invoice": "Invoice mpya",
  "Receipt preview": "Preview ya risiti",
  "Save invoice": "Hifadhi invoice",
  "Invoice saved": "Invoice imehifadhiwa",
  "Invoice marked paid": "Invoice imewekwa kama imelipwa",
  "Invoice deleted": "Invoice imefutwa",
  "Mark paid": "Weka kama imelipwa",
  "Delete invoice": "Futa invoice",
  "No invoices yet. Tap New invoice to create one.":
    "Hakuna invoice bado. Gusa Invoice mpya kutengeneza.",
  "No sales logged yet. Log a sale to generate a receipt.":
    "Hakuna mauzo bado. Andika mauzo ili kutengeneza risiti.",
  "Invoices need the latest database migration.":
    "Run migration mpya ya database ili kutumia Invoice.",
  "Items": "Bidhaa",
  "Add item": "Ongeza bidhaa",
  "Remove": "Ondoa",
  "Customer": "Mteja",
  "Customer phone (optional)": "Simu ya mteja (hiari)",
  "Description": "Maelezo",
  "Qty": "Idadi",
  "Total": "Jumla",
  "Receipt #{n}": "Risiti #{n}",
  "Invoice #{n}": "Invoice #{n}",
  "Mixed": "Mchanganyiko",

  // Stats
  "This week": "Wiki hii",
  "Total Sales": "Jumla ya mauzo",
  "Total Expenses": "Jumla ya matumizi",
  "Estimated profit (sales − expenses)": "Faida (mauzo − matumizi)",
  "Best sellers": "Zinazouzwa zaidi",
  "Daily trend": "Trend ya kila siku",
  "No sales yet this week. Log a transaction to see trends here.":
    "Hakuna mauzo wiki hii bado. Andika transaction kuona trend hapa.",
  "No product sales yet this week.": "Hakuna mauzo ya bidhaa wiki hii bado.",
  "Weekly profit, best-selling products and a 7-day trend are part of Premium.":
    "Faida ya wiki, bidhaa zinazouzwa zaidi na trend wa siku 7 ni sehemu ya Premium.",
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
  "Sales vs expenses": "Mauzo vs matumizi",
  "Top products": "Bidhaa zinazouzwa zaidi",
  "Payment methods": "Njia za malipo",
  "No product sales in this period.": "Hakuna mauzo ya bidhaa katika kipindi hiki.",
  "No transactions in this period.": "Hakuna transactions katika kipindi hiki.",
  "vs previous period": "vs kipindi kilichopita",
  "No previous data": "Hakuna data ya awali",
  "New": "Mpya",
  "This period": "Kipindi hiki",
  "AI insights": "AI insights",
  "AI business advisor": "AI msaidizi wa biashara",
  "Generate insights": "Tengeneza ushauri",
  "Generating...": "Inatengeneza...",
  "Ask a question about your business": "Uliza swali kuhusu biashara yako",
  "Ask AI": "Uliza AI",
  "Thinking...": "Inafikiri...",
  "The AI has read your sales, expenses, stock and top products for the selected period and gives short, practical advice.":
    "AI imeangalia mauzo, matumizi, stock na bidhaa zinazouzwa zaidi kwa kipindi ulichochagua na inatoa ushauri mfupi.",
  "AI is not available yet. Add the AI key and deploy the ai-insights function.":
    "AI haipatikani bado. Weka key ya AI na deploy function ya ai-insights.",
  "You need internet for AI insights.":     "Unahitaji internet kwa AI insights.",
  "AI could not answer right now. Try again.": "AI haikuweza kujibu sasa. Jaribu tena.",
  "AI looks at your sales, expenses, profit and top products for the selected period and gives short, practical advice.":
    "AI inaangalia mauzo, matumizi, faida na bidhaa zinazouzwa zaidi kwa kipindi ulichochagua na inatoa ushauri mfupi.",
  "AI is reading your numbers...": "AI inaangalia namba zako...",
  "AI summary": "Muhtasari wa AI",
  "AI answer": "Jibu la AI",
  Copy: "Nakili",
  Copied: "Imenakiliwa",
  "Quick questions": "Maswali ya haraka",
  "What should I restock?": "Niweke bidhaa gani stock?",
  "How can I raise profit?": "Niongeze faida vipi?",
  "Where am I losing money?": "Ninatapua wapi pesa?",
  "e.g. What should I restock?": "mf. Niweke bidhaa gani stock?",
  "Weekly report": "Ripoti ya wiki",
  "No data": "Hakuna data",

  // Settings
  "Profile": "Profile",
  "Business": "Biashara",
  "Currency": "Fedha",
  "Data & backup": "Data na backup",
  "Database health": "Database check",
  "Support": "Usaidizi",
  "Help center": "Msaada",
  "Chat with us on WhatsApp": "Ongea nasi kwenye WhatsApp",
  "Delete my account": "Futa akaunti yangu",
  "Download a copy of your business data. Keep the file private — it contains your sales and customer details.":
    "Pakua copy ya data ya biashara yako. Usishiriki faili — ina mauzo na taarifa za wateja.",
  "Export sales (CSV)": "Pakua mauzo (CSV)",
  "Download backup (JSON)": "Pakua backup (JSON)",
  "Preparing...": "Inatayarisha...",
  "Check that every table and view this app needs is reachable for your account. Run the latest database migration if a check fails.":
    "Angalia kama table na view zote za app zinapatikana kwa akaunti yako. Kama check imefeli, run migration mpya ya database.",
  "Run check": "Anza check",
  "Checking...": "Inakagua...",
  "All checks passed": "Check wote umepita",
  "Run the latest database migration if a check fails.":
    "Run migration mpya ya database kama check imefeli.",
  "Push notifications": "Push notifications",
  "Get reminders on this device when your trial or Premium is about to end.":
    "Pata kumbusho kwenye kifaa hiki wakati trial au Premium lako linakaribia kuisha.",
  "Enable push notifications": "Washa push notifications",
  "Turn off push notifications": "Zima push notifications",
  "Push notifications are on for this device.": "Push notifications zimewashwa kwa kifaa hiki.",
  "Push notifications are blocked in your browser settings.":
    "Push notifications zimezuiwa kwenye settings ya browser chako.",
  "This browser does not support push notifications.":
    "Browser hii haikubali push notifications.",
  "Push needs the VAPID public key. Add VITE_VAPID_PUBLIC_KEY when keys are ready.":
    "Push inahitaji public key ya VAPID. Ongeza VITE_VAPID_PUBLIC_KEY keys zikiwa tayari.",
  "App tour": "Tour ya app",
  "Show app tour again": "Onyesha tour ya app tena",
  "Learn where every feature is.": "Jifunze kila feature iko wapi.",
  "Coming soon": "Inakuja hivi karibuni",
  "Couldn't save name — try again": "Haikuweza kuhifadhi jina — jaribu tena",
  "Name saved": "Jina limehifadhiwa",
  "Couldn't save business profile — try again": "Haikuweza kuhifadhi profile ya biashara — jaribu tena",
  "Business profile updated": "Taarifa za biashara zimebadilishwa",
  "Add your name": "Ongeza jina lako",
  "Edit business": "Badilisha biashara",
  "Couldn't sign out — try again": "Haikuweza kutoka — jaribu tena",
  "Sales CSV downloaded": "CSV ya mauzo imepakuliwa",
  "Backup downloaded": "Backup imepakuliwa",
  "Couldn't export sales — try again": "Haikuweza kupakua mauzo — jaribu tena",
  "Couldn't download the backup — try again": "Haikuweza kupakua backup — jaribu tena",
  "Couldn't run the database check — try again": "Haikuweza kufanya database check — jaribu tena",
  "Your business isn't set up yet. Finish setup to manage settings.":
    "Biashara yako haija-setup bado. Maliza setup ili kubadilisha settings.",
  "Your business isn't set up yet. Finish setup to see weekly stats.":
    "Biashara yako haija-setup bado. Maliza setup kuona stats.",
  "Your business isn't set up yet. Finish setup to add products.":
    "Biashara yako haija-setup bado. Maliza setup kuongeza bidhaa.",
  "Your business isn't set up yet. Finish setup to start tracking debts.":
    "Biashara yako haija-setup bado. Maliza setup kuanza kufuatilia madeni.",
  "Your business isn't set up yet. Finish setup to show receipts.":
    "Biashara yako haija-setup bado. Maliza setup kuonyesha risiti.",
  "Your business isn't set up yet. Finish setup to manage people.":
    "Biashara yako haija-setup bado. Maliza setup kudhibiti watu.",
  "Your business isn't set up yet. Finish setup to share receipts.":
    "Biashara yako haija-setup bado. Maliza setup kushiriki risiti.",

  // Notifications / bell
  "Notifications": "Arifa",
  "No notifications yet": "Hakuna arifa bado",
  "Mark all read": "Zote zimesomwa",
  "Clear all": "Futa zote",
  "Couldn't load notifications.": "Haikuweza kupakia arifa.",

  // Tour
  "Welcome to BizDash": "Karibu BizDash",
  "This quick tour shows you where everything is. It takes 30 seconds.":
    "Tour hii fupi inakuonyesha kila kitu kiko wapi. Inachukua sekunde 30.",
  "Start tour": "Anza tour",
  "Skip": "Ruka",
  "Skip tour": "Ruka tour",
  "Next": "Endelea",
  "Done": "Maliza",
  "Step {n} of {m}": "Step {n} ya {m}",
  "Navigation": "Menyu",
  "Move between Home, Log, Stock, Debts, Receipts, Stats and Settings from here.":
    "Tembea kati ya Home, Log, Stock, Madeni, Risiti, Stats na Settings kuanzia hapa.",
  "Today's profit": "Faida ya leo",
  "See today's profit, sales and expenses at a glance.":
    "Ona faida ya leo, mauzo na matumizi kwa haraka.",
  "Log sales and expenses": "Andika mauzo na matumizi",
  "Record a sale or expense in seconds. Sales and expenses also work offline.":
    "Andika mauzo au matumizi kwa sekunde chache. Mauzo na matumizi yanafanya kazi hata offline.",
  "Stock and low-stock alerts": "Bidhaa na onyo la stock ndogo",
  "Add products, set prices and see what needs reordering.":
    "Ongeza bidhaa, weka bei na uone zinazohitaji kuagizwa tena.",
  "Premium features": "Features za Premium",
  "Debts, Receipts, Invoices, Stats and AI are Premium. You have a 7-day free trial that starts when you join.":
    "Madeni, Risiti, Invoice, Stats na AI ni Premium. Una trial ya bure ya siku 7 inayoanza unapojiunga.",
  "Settings and help": "Settings na msaada",
  "Change language, manage your plan, turn on push notifications and replay this tour here.":
    "Badilisha lugha, badilisha plan yako, washa push notifications na uone tour hii tena hapa.",

  "Active": "Inatumika",
  "Expired": "Imeisha",
  "Free": "Bure",
  "Plan": "Plan",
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
