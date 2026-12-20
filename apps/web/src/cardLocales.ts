type Labels = Record<
  | 'template'
  | 'copied'
  | 'languageLabel'
  | 'studio'
  | 'title'
  | 'intro'
  | 'contentLabel'
  | 'captionLabel'
  | 'styleLabel'
  | 'saveLabel'
  | 'share'
  | 'scan'
  | 'empty'
  | 'ready'
  | 'error'
  | 'long'
  | 'language',
  string
> & { colors: string[] };
export const locales: Record<string, Labels> = {
  en: {
    template: 'Copy a link to this style',
    copied: 'Style link copied',
    languageLabel: 'Language',
    language: 'English',
    studio: 'Full studio',
    title: 'Make a QR card.',
    intro: 'Turn a link or message into a printable card. No uploads or sign-up.',
    contentLabel: 'Link or text',
    captionLabel: 'Caption',
    styleLabel: 'Colour',
    saveLabel: 'Save PNG',
    share: 'Share',
    scan: 'Scan me',
    empty: 'Sample · Add your own text to save',
    ready: 'Scan verified',
    error: 'Could not finish. Try a shorter message or save as PNG.',
    long: 'Too much data. Shorten the text.',
    colors: ['Iris', 'Citrus', 'Lagoon', 'Rose', 'Graphite'],
  },
  hi: {
    template: 'इस डिज़ाइन का लिंक कॉपी करें',
    copied: 'डिज़ाइन लिंक कॉपी हो गया',
    languageLabel: 'भाषा',
    language: 'हिन्दी',
    studio: 'पूरा स्टूडियो',
    title: 'अपना QR कार्ड बनाएँ',
    intro: 'लिंक या संदेश से प्रिंट करने योग्य कार्ड बनाएँ। बिना अपलोड या साइन अप के।',
    contentLabel: 'लिंक या टेक्स्ट',
    captionLabel: 'शीर्षक',
    styleLabel: 'रंग',
    saveLabel: 'PNG सेव करें',
    share: 'शेयर करें',
    scan: 'स्कैन करें',
    empty: 'नमूना · सेव करने के लिए अपना टेक्स्ट लिखें',
    ready: 'स्कैन जाँच सफल',
    error: 'फिर कोशिश करें या PNG सेव करें।',
    long: 'टेक्स्ट छोटा करें।',
    colors: ['बैंगनी', 'नारंगी', 'हरा', 'गुलाबी', 'काला'],
  },
  es: {
    template: 'Copiar enlace a este estilo',
    copied: 'Enlace al estilo copiado',
    languageLabel: 'Idioma',
    language: 'Español',
    studio: 'Estudio completo',
    title: 'Crea tu tarjeta QR',
    intro: 'Convierte un enlace o mensaje en una tarjeta para imprimir. Sin registro ni cargas.',
    contentLabel: 'Enlace o texto',
    captionLabel: 'Título',
    styleLabel: 'Color',
    saveLabel: 'Guardar PNG',
    share: 'Compartir',
    scan: 'Escanéame',
    empty: 'Ejemplo · Escribe tu texto para guardar',
    ready: 'Lectura verificada',
    error: 'Inténtalo de nuevo o guarda el PNG.',
    long: 'Acorta el texto.',
    colors: ['Violeta', 'Naranja', 'Verde', 'Rosa', 'Grafito'],
  },
  pt: {
    template: 'Copiar link deste estilo',
    copied: 'Link do estilo copiado',
    languageLabel: 'Idioma',
    language: 'Português',
    studio: 'Estúdio completo',
    title: 'Crie seu cartão QR',
    intro:
      'Transforme um link ou mensagem em um cartão para imprimir. Sem cadastro ou envio de dados.',
    contentLabel: 'Link ou texto',
    captionLabel: 'Título',
    styleLabel: 'Cor',
    saveLabel: 'Salvar PNG',
    share: 'Compartilhar',
    scan: 'Escaneie aqui',
    empty: 'Exemplo · Digite seu texto para salvar',
    ready: 'Leitura verificada',
    error: 'Tente de novo ou salve o PNG.',
    long: 'Encurte o texto.',
    colors: ['Violeta', 'Laranja', 'Verde', 'Rosa', 'Grafite'],
  },
  fr: {
    template: 'Copier le lien de ce style',
    copied: 'Lien du style copié',
    languageLabel: 'Langue',
    language: 'Français',
    studio: 'Studio complet',
    title: 'Créez votre carte QR',
    intro:
      'Transformez un lien ou un message en carte à imprimer. Sans inscription ni envoi de données.',
    contentLabel: 'Lien ou texte',
    captionLabel: 'Titre',
    styleLabel: 'Couleur',
    saveLabel: 'Enregistrer le PNG',
    share: 'Partager',
    scan: 'Scannez-moi',
    empty: 'Exemple · Saisissez votre texte pour enregistrer',
    ready: 'Lecture vérifiée',
    error: 'Réessayez ou enregistrez le PNG.',
    long: 'Raccourcissez le texte.',
    colors: ['Violet', 'Orange', 'Vert', 'Rose', 'Graphite'],
  },
  ar: {
    template: 'نسخ رابط هذا التصميم',
    copied: 'تم نسخ رابط التصميم',
    languageLabel: 'اللغة',
    language: 'العربية',
    studio: 'الاستوديو الكامل',
    title: 'صمّم بطاقة QR',
    intro: 'حوّل رابطًا أو رسالة إلى بطاقة جاهزة للطباعة دون تسجيل أو رفع بيانات.',
    contentLabel: 'رابط أو نص',
    captionLabel: 'العنوان',
    styleLabel: 'اللون',
    saveLabel: 'حفظ PNG',
    share: 'مشاركة',
    scan: 'امسح الرمز',
    empty: 'نموذج · أدخل نصك للحفظ',
    ready: 'تم التحقق من الرمز',
    error: 'أعد المحاولة أو احفظ الصورة.',
    long: 'اختصر النص.',
    colors: ['بنفسجي', 'برتقالي', 'أخضر', 'وردي', 'رمادي'],
  },
};
export function chooseLocale(preferences: readonly string[]) {
  for (const tag of preferences) {
    const code = tag.toLowerCase().split('-')[0]!;
    if (Object.hasOwn(locales, code)) return code;
  }
  return 'en';
}

// Style links deliberately exclude the content, caption and any incoming query string.
export function templateHash(locale: string, theme: number) {
  return '#' + new URLSearchParams({ lang: locale, style: String(theme) }).toString();
}
export function readTemplate(hash: string, prefs: readonly string[], colorCount: number) {
  const params = new URLSearchParams(hash.slice(1));
  const style = Number(params.get('style'));
  return {
    locale: chooseLocale([params.get('lang') ?? '', ...prefs]),
    theme: Number.isInteger(style) && style >= 0 && style < colorCount ? style : 0,
  };
}
