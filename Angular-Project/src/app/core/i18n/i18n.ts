/** Requirement #31: languages, text direction and the dictionary. Pure, so it is tested without a browser. */
export type Lang = 'en' | 'ar';
export const LANGUAGES: readonly { code: Lang; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'ar', label: 'العربية' },
];
export const DEFAULT_LANG: Lang = 'en';
export const LANG_STORAGE_KEY = 'se.language.v1';

export const directionOf = (lang: Lang): 'ltr' | 'rtl' => (lang === 'ar' ? 'rtl' : 'ltr');
export const isLang = (v: unknown): v is Lang => v === 'en' || v === 'ar';

/**
 * Keys are the English text's stable names. A key missing in Arabic falls back to English (never to an empty string), so a half-translated
 * screen is still usable. Shared chrome and common messages live here; page texts live in page-dictionary.ts (same format, same lookup).
 */
type Dictionary = Record<string, Record<Lang, string>>;

/*
 * The two large dictionaries (page texts, ~180 KB, and TypeScript messages, ~180 KB) are loaded on demand so they are not part of the
 * initial bundle. The page dictionary is needed in both languages (it holds the English text of every `ui.*` key) and is loaded before
 * the first render by an app initializer. The message dictionary is only used to translate English messages into Arabic, so it is
 * loaded only when Arabic is active.
 */
let PAGE_DICTIONARY: Dictionary = {};
let MESSAGE_DICTIONARY: Dictionary = {};
let pageLoad: Promise<void> | null = null;
let messageLoad: Promise<void> | null = null;

/** Loads what `lang` needs. Safe to call many times: each dictionary is fetched once. */
export function loadDictionaries(lang: Lang): Promise<void> {
  pageLoad ??= import('./page-dictionary').then((m) => {
    PAGE_DICTIONARY = m.PAGE_DICTIONARY;
    reverse = null;
  });
  if (lang !== 'ar') return pageLoad;
  messageLoad ??= import('./message-dictionary').then((m) => {
    MESSAGE_DICTIONARY = m.MESSAGE_DICTIONARY;
    reverse = null;
  });
  return Promise.all([pageLoad, messageLoad]).then(() => undefined);
}

export const DICTIONARY: Dictionary = {
  'nav.products': { en: 'Products', ar: 'المنتجات' },
  'nav.services': { en: 'Services', ar: 'الخدمات' },
  'nav.venues': { en: 'Venues', ar: 'القاعات' },
  'nav.catering': { en: 'Catering', ar: 'التموين' },
  'nav.companies': { en: 'Companies', ar: 'الشركات' },
  'nav.ai': { en: 'AI', ar: 'الذكاء الاصطناعي' },
  'nav.cart': { en: 'Cart', ar: 'السلة' },
  'nav.events': { en: 'My Events', ar: 'فعالياتي' },
  'nav.login': { en: 'Login', ar: 'تسجيل الدخول' },
  'nav.signup': { en: 'Sign up', ar: 'إنشاء حساب' },
  'nav.logout': { en: 'Logout', ar: 'تسجيل الخروج' },
  'nav.language': { en: 'Language', ar: 'اللغة' },
  'nav.currency': { en: 'Currency', ar: 'العملة' },
  'footer.about': { en: 'About', ar: 'من نحن' },
  'footer.contact': { en: 'Contact', ar: 'اتصل بنا' },
  'footer.home': { en: 'Home', ar: 'الرئيسية' },
  'footer.marketplace': { en: 'Marketplace', ar: 'السوق' },
  'footer.help': { en: 'Help and support', ar: 'المساعدة والدعم' },
  'footer.description': { en: 'Find venues, event services and equipment from providers across Jordan.', ar: 'اكتشف القاعات وخدمات الفعاليات والمعدات من مزوّدين في أنحاء الأردن.' },
  'common.save': { en: 'Save', ar: 'حفظ' },
  'common.cancel': { en: 'Cancel', ar: 'إلغاء' },
  'common.loading': { en: 'Loading…', ar: 'جارٍ التحميل…' },
  'common.retry': { en: 'Try again', ar: 'حاول مرة أخرى' },
  'common.empty': { en: 'Nothing to show yet.', ar: 'لا يوجد شيء لعرضه بعد.' },
  'validation.required': { en: 'This field is required.', ar: 'هذا الحقل مطلوب.' },
  'validation.email': { en: 'Enter a valid email address.', ar: 'أدخل بريدًا إلكترونيًا صحيحًا.' },
  'validation.quantity': { en: 'Enter a whole number of at least 1.', ar: 'أدخل عددًا صحيحًا لا يقل عن 1.' },
  'validation.date': { en: 'Choose a valid date.', ar: 'اختر تاريخًا صحيحًا.' },
  "page.explore": { en: "Explore", ar: "استكشف" },
  "page.about": { en: "About us", ar: "من نحن" },
  "about.title": { en: "Good events come together.", ar: "الفعاليات الناجحة تجتمع هنا." },
  "about.intro": { en: "Ensemble connects people planning events with equipment companies and service providers. Compare offers, buy or rent equipment, and book the venue and services you need.", ar: "تربط Ensemble منظمي الفعاليات بشركات المعدات ومزوّدي الخدمات. قارن العروض، واشترِ المعدات أو استأجرها، واحجز القاعة والخدمات التي تحتاجها." },
  "about.cta": { en: "Explore the marketplace", ar: "استكشف السوق" },
  "about.who": { en: "Who it’s for", ar: "لمن هذه المنصة" },
  "role.customers": { en: "Customers", ar: "العملاء" },
  "about.customers": { en: "Browse offers, compare prices, buy or rent equipment and book venues and services.", ar: "تصفّح العروض وقارن الأسعار واشترِ المعدات أو استأجرها واحجز القاعات والخدمات." },
  "role.equipment": { en: "Equipment companies", ar: "شركات المعدات" },
  "about.equipment": { en: "List equipment for sale or rent, set prices and availability, and manage orders.", ar: "اعرض المعدات للبيع أو الإيجار، وحدّد الأسعار والتوفر، وأدِر الطلبات." },
  "role.providers": { en: "Service providers", ar: "مزوّدو الخدمات" },
  "about.providers": { en: "Showcase services, define packages and availability, and respond to booking requests.", ar: "اعرض خدماتك، وحدّد الباقات والتوفر، وردّ على طلبات الحجز." },
  "about.how": { en: "How Ensemble works", ar: "كيف تعمل Ensemble" },
  "about.step1": { en: "Compare offers", ar: "قارن العروض" },
  "about.step1.text": { en: "Look at products, venues and services alongside their terms and availability.", ar: "اطّلع على المنتجات والقاعات والخدمات مع شروطها وتوفرها." },
  "about.step2": { en: "Buy, rent or book", ar: "اشترِ أو استأجر أو احجز" },
  "about.step2.text": { en: "Choose equipment quantities and rental dates, or send a venue or service booking request.", ar: "اختر كميات المعدات وتواريخ الإيجار، أو أرسل طلب حجز لقاعة أو خدمة." },
  "about.step3": { en: "Track the details", ar: "تابع التفاصيل" },
  "about.step3.text": { en: "Follow orders and booking status, and keep event requirements and budget together.", ar: "تابع حالة الطلبات والحجوزات، واجمع متطلبات الفعالية وميزانيتها في مكان واحد." },
  "about.ai": { en: "AI-assisted planning", ar: "تخطيط بمساعدة الذكاء الاصطناعي" },
  "about.contact": { en: "Contact us", ar: "تواصل معنا" },
  "contact.title": { en: "How can we help?", ar: "كيف يمكننا مساعدتك؟" },
  "contact.intro": { en: "Have a question about an equipment order, a rental or a booking? Send us the details.", ar: "هل لديك سؤال عن طلب معدات أو إيجار أو حجز؟ أرسل لنا التفاصيل." },
  "contact.send.title": { en: "Send a message", ar: "أرسل رسالة" },
  "contact.sent": { en: "Your message was sent.", ar: "تم إرسال رسالتك." },
  "field.fullName": { en: "Full name", ar: "الاسم الكامل" },
  "contact.err.name": { en: "Enter your name.", ar: "أدخل اسمك." },
  "field.email": { en: "Email address", ar: "البريد الإلكتروني" },
  "field.subject": { en: "Subject", ar: "الموضوع" },
  "contact.err.subject": { en: "Enter a subject.", ar: "أدخل الموضوع." },
  "field.message": { en: "Message", ar: "الرسالة" },
  "contact.err.message": { en: "Enter your message.", ar: "أدخل رسالتك." },
  "contact.options": { en: "Contact options", ar: "طرق التواصل" },
  "contact.options.text": { en: "For help with a particular listing, find the company’s contact details on its profile.", ar: "للمساعدة في عرض معيّن، ستجد بيانات تواصل الشركة في ملفها." },
  "contact.find": { en: "Find a provider", ar: "ابحث عن مزوّد" },
  "contact.faq": { en: "Frequently asked questions", ar: "الأسئلة الشائعة" },
  "login.title": { en: "Welcome back", ar: "أهلًا بعودتك" },
  "login.intro": { en: "Sign in to plan your next event.", ar: "سجّل الدخول لتخطط لفعاليتك القادمة." },
  "login.or": { en: "or use your email", ar: "أو استخدم بريدك الإلكتروني" },
  "field.emailShort": { en: "Email", ar: "البريد الإلكتروني" },
  "field.password": { en: "Password", ar: "كلمة المرور" },
  "login.err.password": { en: "Password is required.", ar: "كلمة المرور مطلوبة." },
  "login.forgot": { en: "Forgot your password?", ar: "نسيت كلمة المرور؟" },
  "login.new": { en: "Don't have an account?", ar: "ليس لديك حساب؟" },
  "login.create": { en: "Sign up", ar: "إنشاء حساب" },
  "login.useEmail": { en: "Use email instead", ar: "استخدم البريد الإلكتروني بدلًا من ذلك" },
  "login.camera": { en: "Look at the camera", ar: "انظر إلى الكاميرا" },
  "home.askAssistant": { en: "Ask the shopping assistant", ar: "اسأل مساعد التسوق" },
  "home.browseCompanies": { en: "Browse companies", ar: "تصفّح الشركات" },
  "home.browseSale": { en: "Browse for sale", ar: "تصفّح المعروض للبيع" },
  "home.browseFurniture": { en: "Browse furniture, lighting and sound equipment.", ar: "تصفّح الأثاث والإضاءة ومعدات الصوت." },
  "home.browseRentals": { en: "Browse rentals", ar: "تصفّح الإيجارات" },
  "home.buyOrRent": { en: "Buy for future events or rent for the dates you need.", ar: "اشترِ لفعالياتك القادمة أو استأجر للتواريخ التي تحتاجها." },
  "home.checkMissing": { en: "Check what’s missing", ar: "تحقّق مما ينقصك" },
  "home.reviews": { en: "Customer reviews", ar: "آراء العملاء" },
  "home.describeEvent": { en: "Describe your event to get help exploring equipment, layout ideas and your planning budget.", ar: "صِف فعاليتك لتحصل على مساعدة في اختيار المعدات وأفكار التوزيع وميزانية التخطيط." },
  "home.equipmentRent": { en: "Equipment for rent", ar: "معدات للإيجار" },
  "home.equipmentSale": { en: "Equipment for sale", ar: "معدات للبيع" },
  "home.equipmentWay": { en: "Equipment, your way", ar: "المعدات كما تريدها" },
  "home.exploreDesign": { en: "Explore event design", ar: "استكشف تصميم الفعاليات" },
  "home.exploreOffers": { en: "Explore provider offers", ar: "استكشف عروض المزوّدين" },
  "home.bundles": { en: "Explore providers that bundle equipment, setup or event services in one offer.", ar: "استكشف مزوّدين يجمعون المعدات والتجهيز وخدمات الفعاليات في عرض واحد." },
  "home.exploreProviders": { en: "Explore service providers", ar: "استكشف مزوّدي الخدمات" },
  "ai.hintExample": { en: "Try: I'm planning a wedding for 150 guests, what do I need?", ar: "جرّب: بدي أعمل عرس لـ150 شخص، شو بلزمني؟" },
  "ai.translateHint": { en: "Translate hint", ar: "ترجمة التلميح" },
  "home.previousEquipment": { en: "Previous equipment", ar: "المعدات السابقة" },
  "home.nextEquipment": { en: "Next equipment", ar: "المعدات التالية" },
  "home.equipmentSlides": { en: "Equipment slides", ar: "شرائح المعدات" },
  "home.goToSlide": { en: "Go to slide", ar: "الانتقال إلى الشريحة" },
  "home.exploreAll": { en: "Explore venues, equipment suppliers and service providers.", ar: "استكشف القاعات وموردي المعدات ومزوّدي الخدمات." },
  "home.findApproved": { en: "Find approved providers in the company directory.", ar: "اعثر على مزوّدين معتمدين في دليل الشركات." },
  "home.findGear": { en: "Find gear for the dates of your event.", ar: "اعثر على المعدات لتواريخ فعاليتك." },
  "home.findTeam": { en: "Find your event team", ar: "اعثر على فريق فعاليتك" },
  "home.followCustomer": { en: "Follow a customer from creating an event to checking delivery and booking status.", ar: "تابع عميلًا من إنشاء الفعالية حتى متابعة التوصيل وحالة الحجز." },
  "home.lookFeedback": { en: "Look for customer feedback on the listings you’re comparing.", ar: "اطّلع على آراء العملاء في العروض التي تقارن بينها." },
  "home.mostRequested": { en: "Most requested equipment", ar: "المعدات الأكثر طلبًا" },
  "home.packages": { en: "Packages &amp; offers", ar: "الباقات والعروض" },
  "home.planEvent": { en: "Plan an event", ar: "خطّط لفعالية" },
  "home.planHelp": { en: "Plan with a little help", ar: "خطّط بقليل من المساعدة" },
  "home.questions": { en: "Questions? Contact us", ar: "لديك أسئلة؟ تواصل معنا" },
  "home.rentPerDay": { en: "Rent per day", ar: "الإيجار باليوم" },
  "home.noRankings": { en: "Request rankings are not available yet. You can browse by offer type.", ar: "ترتيب الطلبات غير متوفر بعد. يمكنك التصفّح حسب نوع العرض." },
  "home.search": { en: "Search", ar: "بحث" },
  "home.inAction": { en: "See Ensemble in action.", ar: "شاهد Ensemble أثناء العمل." },
  "home.startWith": { en: "Start with the space, the equipment or the people you need.", ar: "ابدأ بالمكان أو المعدات أو الأشخاص الذين تحتاجهم." },
  "home.viewAll": { en: "View all equipment", ar: "عرض كل المعدات" },
  "home.viewEquipment": { en: "View equipment", ar: "عرض المعدات" },
  "home.lookingFor": { en: "What are you looking for?", ar: "عمّ تبحث؟" },
  "home.hero": { en: "Where every event comes together.", ar: "حيث تجتمع كل فعالية." },
  "reg.optional": { en: "optional", ar: "اختياري" },
  "reg.licence": { en: "Business licence", ar: "الترخيص التجاري" },
  "reg.licenceHint": { en: "The administrator checks your licence before approving your account.", ar: "يتحقق المسؤول من ترخيصك قبل الموافقة على حسابك." },
  "reg.licencePicture": { en: "Picture of the trade licence", ar: "صورة السجل التجاري" },
  "reg.licencePictureShort": { en: "Trade licence picture", ar: "صورة السجل التجاري" },
  "reg.workPhotos": { en: "Photos of your work", ar: "صور من أعمالك" },
  "reg.workPhotosHint": { en: "Add 2 to 4 photos of your equipment, venue or past events. The admin checks them before approving your account.", ar: "أضف من 2 إلى 4 صور لمعداتك أو مكانك أو فعالياتك السابقة. يراجعها المسؤول قبل الموافقة على حسابك." },
  "reg.added": { en: "Added", ar: "مضافة" },
  "reg.missing": { en: "Missing", ar: "ناقصة" },
  "reg.crNumber": { en: "Commercial registration number", ar: "رقم السجل التجاري" },
  "reg.taxNumber": { en: "Tax number", ar: "الرقم الضريبي" },
  "reg.productPhotos": { en: "Product photos", ar: "صور المنتجات" },
  "reg.productPhotosHint": { en: "Up to 4 photos of your equipment. They appear on your company profile; products with prices are added later from your dashboard.", ar: "حتى 4 صور لمعداتك. تظهر في صفحة شركتك، وتُضاف المنتجات بأسعارها لاحقاً من لوحة التحكم." },
  "reg.addPhotos": { en: "Add photos", ar: "أضف صوراً" },
  "reg.name": { en: "Name", ar: "الاسم" },
  "reg.edit": { en: "Edit", ar: "تعديل" },
  "reg.serviceCategory": { en: "Your service category", ar: "فئة خدمتك" },
  "reg.acceptTerms": { en: "You must accept the terms to continue.", ar: "يجب أن توافق على الشروط للمتابعة." },
  "reg.skipLater": { en: "You can skip this and add it later in My Profile and My Addresses.", ar: "يمكنك تخطي هذا وإضافته لاحقًا في ملفي وعناويني." },
  "reg.whatOffer": { en: "What do you offer?", ar: "ماذا تقدّم؟" },
  "reg.keptAnswers": { en: "We kept your answers. For your security the password is never saved, so please type it again.", ar: "احتفظنا بإجاباتك. لأمانك لا تُحفظ كلمة المرور أبدًا، لذا اكتبها مرة أخرى." },
  "reg.type": { en: "Type", ar: "النوع" },
  "reg.tryAgain": { en: "Try again", ar: "حاول مرة أخرى" },
  "reg.personSignsIn": { en: "This is the person who signs in. Fields marked * are required.", ar: "هذا هو الشخص الذي يسجّل الدخول. الحقول المعلّمة بـ * مطلوبة." },
  "reg.publicProfile": { en: "These details appear on your public profile once an administrator approves it.", ar: "تظهر هذه التفاصيل في ملفك العام بعد موافقة المسؤول." },
  "reg.categoriesFailed": { en: "The equipment categories could not be loaded. You can add specialisations later.", ar: "تعذّر تحميل فئات المعدات. يمكنك إضافة التخصصات لاحقًا." },
  "reg.specialisations": { en: "Specialisations", ar: "التخصصات" },
  "nav.signIn": { en: "Sign in", ar: "تسجيل الدخول" },
  "reg.serviceScope": { en: "Service scope", ar: "نطاق الخدمة" },
  "reg.reviewCreate": { en: "Review and create", ar: "المراجعة والإنشاء" },
  "reg.pictures": { en: "Pictures", ar: "الصور" },
  "reg.uploadHint": { en: "Choose JPG, PNG or WEBP pictures from your computer. They are made smaller and saved with your account.", ar: "اختر صور JPG أو PNG أو WEBP من جهازك. تُصغَّر الصور وتُحفظ مع حسابك." },
  "reg.profilePicture": { en: "Profile picture", ar: "الصورة الشخصية" },
  "reg.logo": { en: "Logo", ar: "الشعار" },
  "reg.cover": { en: "Cover image", ar: "صورة الغلاف" },
  "reg.choosePicture": { en: "Choose picture", ar: "اختر صورة" },
  "reg.changePicture": { en: "Change picture", ar: "تغيير الصورة" },
  "reg.removePicture": { en: "Remove", ar: "إزالة" },
  "reg.preparing": { en: "Preparing...", ar: "جارٍ التجهيز..." },
  "reg.pasteImage": { en: "Paste a public image link (https://). Uploading files is not available yet.", ar: "الصق رابط صورة عامًا (https://). رفع الملفات غير متاح بعد." },
  "reg.passwordsMismatch": { en: "Passwords do not match.", ar: "كلمتا المرور غير متطابقتين." },
  "login.password": { en: "Password", ar: "كلمة المرور" },
  "reg.offers": { en: "Offers", ar: "العروض" },
  "reg.notAvailable": { en: "Not available yet. It is waiting for the team to add it.", ar: "غير متاح بعد. بانتظار أن يضيفه الفريق." },
  "reg.mobile": { en: "Mobile", ar: "الهاتف المحمول" },
  "reg.mobileNumber": { en: "Mobile number", ar: "رقم الهاتف المحمول" },
  "reg.makeYours": { en: "Make it yours", ar: "اجعله خاصًا بك" },
  "reg.logoLink": { en: "Logo link", ar: "رابط الشعار" },
  "reg.location": { en: "Location", ar: "الموقع" },
  "reg.loadingCategories": { en: "Loading categories…", ar: "جارٍ تحميل الفئات…" },
  "reg.governorate": { en: "Governorate", ar: "المحافظة" },
  "reg.fullName": { en: "Full name", ar: "الاسم الكامل" },
  "reg.neverSave": { en: "For your security we never save your password in this browser, even while you fill in the steps.", ar: "لأمانك لا نحفظ كلمة المرور في هذا المتصفح أبدًا، حتى أثناء تعبئة الخطوات." },
  "reg.equipmentSpecialisations": { en: "Equipment specialisations", ar: "تخصصات المعدات" },
  "reg.equipmentCompanies": { en: "Equipment companies sell or rent equipment. Products, prices, deposits and stock are added later from your dashboard.", ar: "شركات المعدات تبيع المعدات أو تؤجّرها. تُضاف المنتجات والأسعار والتأمينات والمخزون لاحقًا من لوحة التحكم." },
  "reg.addressHint": { en: "Enter the street address and the city, or leave the address empty.", ar: "أدخل عنوان الشارع والمدينة، أو اترك العنوان فارغًا." },
  "reg.email": { en: "Email", ar: "البريد الإلكتروني" },
  "reg.description": { en: "Description", ar: "الوصف" },
  "reg.deliveryAddress": { en: "Delivery address", ar: "عنوان التوصيل" },
  "reg.createAccount": { en: "Create your account", ar: "أنشئ حسابك" },
  "reg.covers": { en: "Covers", ar: "يغطي" },
  "reg.coveredLocations": { en: "Covered locations", ar: "المناطق المغطاة" },
  "reg.coverLink": { en: "Cover image link", ar: "رابط صورة الغلاف" },
  "reg.confirmPassword": { en: "Confirm password", ar: "تأكيد كلمة المرور" },
  "reg.city": { en: "City", ar: "المدينة" },
  "reg.choose": { en: "Choose…", ar: "اختر…" },
  "reg.chooseCategory": { en: "Choose the one category that describes your business. It decides your dashboard and cannot be changed later without the administrator.", ar: "اختر الفئة الوحيدة التي تصف عملك. تحدد لوحة التحكم ولا يمكن تغييرها لاحقًا دون المسؤول." },
  "reg.chooseOne": { en: "Choose one category to continue.", ar: "اختر فئة واحدة للمتابعة." },
  "reg.chooseHow": { en: "Choose how you will use Ensemble. You can sign in with the same email afterwards.", ar: "اختر كيف ستستخدم Ensemble. يمكنك تسجيل الدخول بالبريد نفسه بعد ذلك." },
  "reg.chooseType": { en: "Choose an account type to continue.", ar: "اختر نوع الحساب للمتابعة." },
  "reg.chooseOffer": { en: "Choose Sale, Rental or Sale and rental.", ar: "اختر بيع أو إيجار أو بيع وإيجار." },
  "reg.checkDetails": { en: "Check your details. Use Edit to change a step.", ar: "راجع بياناتك. استخدم تعديل لتغيير خطوة." },
  "reg.category": { en: "Category", ar: "الفئة" },
  "reg.business": { en: "Business", ar: "النشاط التجاري" },
  "reg.businessPhone": { en: "Business phone", ar: "هاتف العمل" },
  "reg.businessEmail": { en: "Business email", ar: "بريد العمل" },
  "reg.businessReviewed": { en: "Business accounts are reviewed by an administrator before the dashboard opens.", ar: "تتم مراجعة حسابات الأعمال من المسؤول قبل فتح لوحة التحكم." },
  "reg.back": { en: "Back", ar: "رجوع" },
  "reg.passwordRule": { en: "At least 8 characters with a letter and a number.", ar: "8 أحرف على الأقل تتضمن حرفًا ورقمًا." },
  "reg.haveAccount": { en: "Already have an account?", ar: "لديك حساب بالفعل؟" },
  "reg.address": { en: "Address", ar: "العنوان" },
  "reg.afterVerify": { en: "After you verify your email you can start using your account right away.", ar: "بعد تأكيد بريدك الإلكتروني يمكنك البدء باستخدام حسابك مباشرة." },
  "home.equipment": { en: "Equipment", ar: "المعدات" },
  "home.buy": { en: "Buy", ar: "شراء" },
  "reg.afterVerifyBusiness": { en: "After you verify your email, an administrator reviews your application. You can sign in to check its status, but your dashboard opens only after approval.", ar: "بعد تأكيد بريدك يراجع المسؤول طلبك. يمكنك تسجيل الدخول لمعرفة حالته، لكن لوحة التحكم تُفتح بعد الموافقة فقط." },
  "reg.account": { en: "Account", ar: "الحساب" },
  "reg.fewDetails": { en: "A few details so customers find the right provider. Menus, prices, packages and calendars come later in your dashboard.", ar: "بعض التفاصيل ليجد العملاء المزوّد المناسب. القوائم والأسعار والباقات والتقويمات تأتي لاحقًا في لوحة التحكم." },
  "dash.admin": { en: "Admin dashboard", ar: "لوحة تحكم المسؤول" },
  "dash.refresh": { en: "Refresh", ar: "تحديث" },
  "dash.contactMessages": { en: "Contact messages", ar: "رسائل التواصل" },
  "dash.notifications": { en: "Notifications Center", ar: "مركز الإشعارات" },
  "dash.reports": { en: "Reports and analytics", ar: "التقارير والتحليلات" },
  "dash.publicText": { en: "Public page text", ar: "نصوص الصفحات العامة" },
  "dash.aiStatus": { en: "AI status", ar: "حالة الذكاء الاصطناعي" },
  "dash.masterOrders": { en: "Master orders", ar: "الطلبات الرئيسية" },
  "dash.reviewModeration": { en: "Review moderation", ar: "مراجعة التقييمات" },
  "dash.providerCategories": { en: "Provider categories", ar: "فئات المزوّدين" },
  "dash.loading": { en: "Loading dashboard…", ar: "جارٍ تحميل لوحة التحكم…" },
  "dash.breakdown": { en: "Breakdown", ar: "التفصيل" },
  "dash.metric": { en: "Metric", ar: "المؤشر" },
  "dash.count": { en: "Count", ar: "العدد" },
  "dash.product": { en: "Product", ar: "المنتج" },
  "dash.unitsRequested": { en: "Units requested", ar: "الوحدات المطلوبة" },
  "dash.noRank": { en: "No product requests to rank.", ar: "لا توجد طلبات منتجات لترتيبها." },
  "dash.noIds": { en: "Product identifiers or requested quantities are unavailable.", ar: "معرّفات المنتجات أو الكميات المطلوبة غير متوفرة." },
  "dash.revenueMonth": { en: "Revenue by month", ar: "الإيرادات حسب الشهر" },
  "dash.month": { en: "Month", ar: "الشهر" },
  "dash.sales": { en: "Sales", ar: "المبيعات" },
  "dash.rentals": { en: "Rentals", ar: "الإيجارات" },
  "dash.awaiting": { en: "Metrics awaiting data sources", ar: "مؤشرات بانتظار مصادر البيانات" },
  "dash.company": { en: "Company dashboard", ar: "لوحة تحكم الشركة" },
  "dash.provider": { en: "Service provider dashboard", ar: "لوحة تحكم مزوّد الخدمة" },
  "del.title": { en: "Delivery", ar: "التوصيل" },
  "del.contracts": { en: "Delivery contracts", ar: "عقود التوصيل" },
  "del.noContracts": { en: "No delivery contract yet.", ar: "لا يوجد عقد توصيل بعد." },
  "del.feeQuoted": { en: "fee quoted per shipment", ar: "الرسوم تُحدَّد لكل شحنة" },
  "del.payer.customer": { en: "paid by the customer", ar: "يدفعها العميل" },
  "del.payer.supplier": { en: "paid by the supplier", ar: "يدفعها المورّد" },
  "del.payerOpen": { en: "payer not set", ar: "الدافع غير محدد" },
  "del.status.active": { en: "active", ar: "فعّال" },
  "del.status.ended": { en: "ended", ar: "منتهٍ" },
  "del.status.proposed": { en: "waiting for the provider", ar: "بانتظار موافقة المزوّد" },
  "del.status.declined": { en: "declined", ar: "مرفوض" },
  "del.status.withdrawn": { en: "withdrawn", ar: "مسحوب" },
  "del.withdraw": { en: "Withdraw", ar: "سحب العرض" },
  "del.endReason": { en: "Reason for ending", ar: "سبب الإنهاء" },
  "del.end": { en: "End", ar: "إنهاء" },
  "del.add": { en: "Add a contract", ar: "إضافة عقد" },
  "del.noProviders": { en: "No approved company in the Delivery category is available yet.", ar: "لا توجد شركة معتمدة في فئة التوصيل بعد." },
  "del.provider": { en: "Delivery provider", ar: "مزوّد التوصيل" },
  "del.areas": { en: "Governorates covered", ar: "المحافظات المشمولة" },
  "del.fee": { en: "Fee per leg (JOD, empty = quoted later)", ar: "الرسوم لكل مرحلة (دينار، فارغ = تُحدَّد لاحقًا)" },
  "del.payer": { en: "Who pays the fee", ar: "من يدفع الرسوم" },
  "del.save": { en: "Save contract", ar: "حفظ العقد" },
  "del.shipments": { en: "Shipments to request", ar: "شحنات يمكن طلبها" },
  "del.noShippable": { en: "No accepted order or rental needs a shipment.", ar: "لا يوجد طلب أو إيجار مقبول يحتاج إلى شحنة." },
  "del.noShippableBooking": { en: "No confirmed booking needs a shipment.", ar: "لا يوجد حجز مؤكد يحتاج إلى شحنة." },
  "del.leg.delivery": { en: "delivery", ar: "توصيل" },
  "del.leg.return": { en: "return", ar: "إرجاع" },
  "del.feePending": { en: "fee pending", ar: "الرسوم قيد التحديد" },
  "del.request": { en: "Request shipment", ar: "طلب شحنة" },
  "del.limits": { en: "Checks run in this browser; the shared API has no server rules or transactions, so two people acting at the same moment can still create a duplicate.", ar: "تتم الفحوصات في هذا المتصفح؛ الواجهة المشتركة لا تحتوي على قواعد خادم أو معاملات، لذا قد ينشأ تكرار إذا تصرّف شخصان في اللحظة نفسها." },
  'notification.title': { en: 'Notifications', ar: 'الإشعارات' },
};

export function translate(lang: Lang, key: string): string {
  const entry = DICTIONARY[key] ?? PAGE_DICTIONARY[key];
  if (!entry) return key; // an unknown key shows itself: a missing translation is visible, not blank
  return entry[lang] || entry[DEFAULT_LANG];
}

let reverse: Map<string, string> | null = null;
/** English text -> Arabic, from all three dictionaries (built once). */
function arabicIndex(): Map<string, string> {
  if (reverse) return reverse;
  reverse = new Map();
  for (const dict of [MESSAGE_DICTIONARY, PAGE_DICTIONARY, DICTIONARY]) for (const entry of Object.values(dict)) if (entry.ar) reverse.set(entry.en, entry.ar);
  return reverse;
}

/**
 * Translates an application message that was written in English in TypeScript (an error, a toast, a validation message, a status label).
 * Only text found in the dictionaries is translated; anything else is returned unchanged, so user content, names and server texts are
 * never altered. Handles stored status codes ('under_review' -> 'Under review') and "Known message: detail" (the detail is kept as is).
 */
export function translateText(lang: Lang, text: string | null | undefined): string {
  if (text === null || text === undefined) return '';
  const value = String(text);
  if (lang === DEFAULT_LANG || !value.trim()) return value;
  const index = arabicIndex();
  const exact = index.get(value) ?? index.get(value.trim());
  if (exact) return exact;
  if (/^[a-z]+(?:[_-][a-z]+)*$/.test(value)) {
    const words = value.replace(/[_-]/g, ' ');
    const label = index.get(words.charAt(0).toUpperCase() + words.slice(1));
    if (label) return label;
  }
  const colon = value.indexOf(': ');
  if (colon > 0) {
    const head = index.get(value.slice(0, colon + 1)) ?? index.get(value.slice(0, colon));
    if (head) return `${head.replace(/[:：]?$/, ':')} ${value.slice(colon + 2)}`;
  }
  return value;
}

