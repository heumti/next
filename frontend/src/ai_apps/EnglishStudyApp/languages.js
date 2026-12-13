// Shared conversation-study app (app-11 영어 공부) reused for French / Japanese / Spanish.
// Locations, situations and scene pictures are identical; only the conversation language changes.
export const STUDY_LANGUAGES = {
  en: {
    code: 'en',
    ko: '영어',
    nameEn: 'English',
    serviceName: '영어 공부',
    speechLang: 'en-US',
    icon: '/service-icons/app-11.svg',
    partnerAvatar: '/study-partners/partner-en.jpg', // 대화 상대(여성) 아이콘
  },
  fr: {
    code: 'fr',
    ko: '프랑스어',
    nameEn: 'French',
    serviceName: '프랑스어 공부',
    speechLang: 'fr-FR',
    icon: '/service-icons/app-13.svg',
    partnerAvatar: '/study-partners/partner-fr.jpg', // 대화 상대(여성) 아이콘
  },
  ja: {
    code: 'ja',
    ko: '일본어',
    nameEn: 'Japanese',
    serviceName: '일본어 공부',
    speechLang: 'ja-JP',
    icon: '/service-icons/app-14.svg',
    partnerAvatar: '/study-partners/partner-ja.jpg', // 대화 상대(여성) 아이콘
  },
  es: {
    code: 'es',
    ko: '스페인어',
    nameEn: 'Spanish',
    serviceName: '스페인어 공부',
    speechLang: 'es-ES',
    icon: '/service-icons/app-15.svg',
    partnerAvatar: '/study-partners/partner-es.jpg', // 대화 상대(여성) 아이콘
  },
};

export function getStudyLanguage(code) {
  return STUDY_LANGUAGES[code] || STUDY_LANGUAGES.en;
}
