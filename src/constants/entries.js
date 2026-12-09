export const ENTRY_TYPES = Object.freeze({
  MICRONATION: 'micronation',
  ORGANIZATION: 'organization'
})

export const ENTRY_TYPE_CONFIG = Object.freeze({
  [ENTRY_TYPES.MICRONATION]: Object.freeze({
    collectionTranslationKey: 'micronations',
    namePlaceholderTranslationKey: 'entryForm.micronationNamePlaceholder',
    imageField: 'flag',
    imageTranslationKey: 'entryForm.flag',
    optionalImageTranslationKey: 'entryForm.flagOptional',
    currentImageTranslationKey: 'entryForm.currentFlag',
    imageTooltipTitle: 'Flag',
    profilePath: 'directory',
    profileIdentifier: 'id'
  }),
  [ENTRY_TYPES.ORGANIZATION]: Object.freeze({
    collectionTranslationKey: 'organizations',
    namePlaceholderTranslationKey: 'entryForm.organizationNamePlaceholder',
    imageField: 'logo',
    imageTranslationKey: 'entryForm.logo',
    optionalImageTranslationKey: 'entryForm.logoOptional',
    currentImageTranslationKey: 'entryForm.currentLogo',
    imageTooltipTitle: 'Logo',
    profilePath: 'organizations',
    profileIdentifier: 'name'
  })
})

export const SOURCE_LOAD_STATES = Object.freeze({
  LOADING: 'loading',
  LOADED: 'loaded',
  ERROR: 'error'
})
