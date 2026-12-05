import { translate } from '../i18n.js'

export function buildTooltipTexts() {
  return Array.from({ length: 20 }, (_, index) => translate(`entryTooltips.${index}`))
}
