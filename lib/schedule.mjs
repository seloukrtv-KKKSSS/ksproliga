export const UNCONFIRMED_MATCH_DATE = "Дата уточнюється"
export const UNCONFIRMED_MATCH_TIME = "Час уточнюється"

/** @param {string | null | undefined} [value] */
export function getScheduledMatchTime(value) {
  const time = value?.trim().slice(0, 5)
  return time && time !== "00:00" && /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : null
}
