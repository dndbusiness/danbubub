/**
 * התיקיות של לקוח בדרייב (דן 10/12: "הקבצים מהוואטסאפ מתווספים אך לא לתיקייה הפרסונלית של הלקוח שמשויכת למערכת").
 * ללקוח יש תיקיית מערכת (driveFolder — "הר-אל — <שם>", נפתחת אוטומטית) ותיקיות אישיות שמשויכות לכרטיס (driveLinks — "+ תיקייה קיימת").
 * קבצים שנכנסים (וואטסאפ, מייל, המסמך המסכם) — לתיקייה האישית הראשונה שמשויכת; אין — לתיקיית המערכת. קריאה — מכולן.
 */
type Doc = Record<string, unknown>
export const isFolderId = (v: unknown) => /^[A-Za-z0-9_-]{10,}$/.test(String(v ?? ''))
/** כל התיקיות, לפי הסדר: האישיות (כפי ששויכו), ואחריהן תיקיית המערכת. בלי כפולים */
export function clientFolders(c: Doc | null | undefined): string[] {
  if (!c) return []
  const links = (Array.isArray(c.driveLinks) ? (c.driveLinks as Doc[]) : []).map((l) => String(l?.id ?? '')).filter(isFolderId)
  return [...new Set([...links, ...(isFolderId(c.driveFolder) ? [String(c.driveFolder)] : [])])]
}
/** לאן שומרים קובץ שנכנס: התיקייה האישית הראשונה; אם אין — תיקיית המערכת; אם אין בכלל — null (נפתחת תיקיית מערכת) */
export const saveFolderOf = (c: Doc | null | undefined): string | null => clientFolders(c)[0] ?? null
