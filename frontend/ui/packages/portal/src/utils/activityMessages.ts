export const EMPTY_ACTIVITY_MESSAGE: ActivityMessage = {
  messageTemplate: '',
}

export const LINK_PLACEHOLDER = '{link}'

export type ActivityMessageLink = {
  path: string
  displayName: string
}

export type ActivityMessage = {
  messageTemplate: string
  links?: ActivityMessageLink[]
}
