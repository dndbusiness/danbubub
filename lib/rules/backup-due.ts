/**
 * דן 17/12: "אין גיבוי עדכני — הגיבוי התקין האחרון מ-14/12". התזמון של GitHub ב-03:00 (ראש שעה) נזרק / מתעכב בימים עמוסים,
 * ולכן הגיבוי הלילי גם נבדק כל 15 דק׳: אם עוד לא נשמר היום (שעון ישראל, מ-03:00) עותק מחוץ לשרת — מריצים עכשיו.
 * פונקציה טהורה: מה שכתוב ב-runs/drive + השעה → האם להריץ.
 */
export interface BackupRun { day?: string; at?: string; status?: string; via?: string; driveOk?: boolean; mailOk?: boolean; tryAt?: string }

export function israelParts(now: Date): { day: string; hour: number } {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
  const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]))
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) }
}

export const BACKUP_FROM_HOUR = 3
export const BACKUP_RETRY_MIN = 20

export function backupDue(run: BackupRun | null | undefined, now: Date): { due: boolean; day: string; why: string } {
  const { day, hour } = israelParts(now)
  if (hour < BACKUP_FROM_HOUR) return { due: false, day, why: 'לפני 03:00' }
  const offsite = !!run && run.status === 'ok' && run.via === 'nightly' && (run.driveOk || run.mailOk)
  if (offsite && run!.day === day) return { due: false, day, why: 'כבר נשמר היום' }
  if (run?.tryAt && now.getTime() - new Date(run.tryAt).getTime() < BACKUP_RETRY_MIN * 60e3) return { due: false, day, why: 'ניסיון ב-20 הדקות האחרונות' }
  return { due: true, day, why: run?.day ? 'הגיבוי האחרון מ-' + run.day : 'אין גיבוי' }
}
