import { translate } from '../i18n.js'

export function buildTooltipTexts() {
  return Array.from({ length: 21 }, (_, index) => translate(`entryTooltips.${index}`))
}
