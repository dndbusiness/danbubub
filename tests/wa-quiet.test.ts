import { describe, expect, it } from 'vitest'
import { ilHm, inQuiet, isAutoBy, quietCfg } from '@/lib/rules/wa-quiet'

/** דן 14/12: "הודעות לא יבוצעו ללקוחות אחרי 20:30 למעט הודעות יזומות ולא אוטומטיות" */
describe('שעות שקט ללקוחות', () => {
  it('20:30–08:00 כברירת מחדל, כולל מעבר חצות', () => {
    const c = quietCfg(null)
    expect(c).toEqual({ from: '20:30', to: '08:00' })
    for (const hm of ['20:30', '22:00', '00:00', '03:15', '07:59']) expect(inQuiet(hm, c)).toBe(true)
    for (const hm of ['08:00', '12:00', '20:29']) expect(inQuiet(hm, c)).toBe(false)
  })
  it('טווח באותו יום, וכבוי כשההתחלה = הסוף', () => {
    expect(inQuiet('14:00', quietCfg({ from: '13:00', to: '15:00' }))).toBe(true)
    expect(inQuiet('16:00', quietCfg({ from: '13:00', to: '15:00' }))).toBe(false)
    expect(inQuiet('23:00', quietCfg({ from: '00:00', to: '00:00' }))).toBe(false)
    expect(quietCfg({ from: '25:00', to: 'x' })).toEqual({ from: '20:30', to: '08:00' })
  })
  it('אוטומטי = הבוט, חימום, פתיחה, ג׳ובים; אדם (dan / hadas) — לא', () => {
    for (const b of ['whatsapp-bot', 'warm', 'warm-new', 'wa-office', 'auto', 'journey']) expect(isAutoBy(b)).toBe(true)
    for (const b of ['dan', 'hadas', 'nissim']) expect(isAutoBy(b)).toBe(false)
  })
  it('השעה לפי שעון ישראל', () => {
    expect(ilHm(new Date('2026-12-14T18:45:00Z'))).toBe('20:45')
    expect(ilHm(new Date('2026-07-14T17:45:00Z'))).toBe('20:45')
  })
})
