import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'

import en from './en.json'
import { webEnglish } from './web-en'

const ru = {
  status: {
    not_installed: 'Не установлен',
    installing: 'Установка',
    stopped: 'Остановлен',
    starting: 'Запускается',
    running: 'Работает',
    stopping: 'Останавливается',
    updating: 'Обновляется',
    crashed: 'Завершился',
    error: 'Ошибка',
    unknown: 'Неизвестно',
  },
}

export function configureI18n(): void {
  void i18n.use(initReactI18next).init({
    resources: { ru: { translation: ru }, en: { translation: { ...en, ...webEnglish } } },
    lng: 'ru',
    fallbackLng: 'ru',
    keySeparator: false,
    interpolation: { escapeValue: false },
    returnNull: false,
  })

  // Status keys use the same flat namespace as UI phrases.
  for (const [key, value] of Object.entries(ru.status)) {
    i18n.addResource('ru', 'translation', `status.${key}`, value)
  }
}
