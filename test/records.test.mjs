import { describe, expect, test } from "bun:test"
import "../page/records.js"

const V = globalThis.RecordsView
const at = (iso) => ({ time: iso, status: "claimed", account: "A", plan: "zcode-v3-start-plan-1112" })

describe("领取记录过滤", () => {
  test("今天只算本地当天", () => {
    const now = Date.parse("2026-11-12T21:00:00+08:00")
    const rows = [
      at("2026-11-12T20:49:52+08:00"),
      at("2026-11-11T23:59:00+08:00"),
      at("2026-11-06T19:55:00+08:00"),
    ]
    expect(V.filterRecords(rows, { period: "today", now }).map((r) => r.time)).toEqual(["2026-11-12T20:49:52+08:00"])
  })

  test("最近 7 天和最近 30 天按滚动窗口", () => {
    const now = Date.parse("2026-11-12T21:00:00+08:00")
    const rows = [at("2026-11-12T20:00:00+08:00"), at("2026-11-06T20:00:00+08:00"), at("2026-10-01T20:00:00+08:00")]
    expect(V.filterRecords(rows, { period: "7d", now }).length).toBe(2)
    expect(V.filterRecords(rows, { period: "30d", now }).length).toBe(2)
  })

  test("默认只保留领取成功", () => {
    const rows = [
      at("2026-11-12T20:00:00+08:00"),
      { ...at("2026-11-12T19:00:00+08:00"), status: "failed" },
    ]
    expect(V.filterRecords(rows, { period: "today", now: Date.parse("2026-11-12T21:00:00+08:00") }).length).toBe(1)
    expect(V.filterRecords(rows, { period: "today", onlySuccess: false, now: Date.parse("2026-11-12T21:00:00+08:00") }).length).toBe(2)
  })
})

describe("成功统计", () => {
  test("按账号计数并补齐 0 次账号", () => {
    const rows = [
      { ...at("2026-11-12T20:00:00+08:00"), account: "ZCode" },
      { ...at("2026-11-12T19:00:00+08:00"), account: "ZCode" },
      { ...at("2026-11-12T18:00:00+08:00"), account: "elugo770" },
      { ...at("2026-11-12T17:00:00+08:00"), account: "ZCode", status: "failed" },
    ]
    const s = V.summarize(rows, [{ name: "ZCode" }, { name: "elugo770" }, { name: "zclaim3" }])
    expect(s.total).toBe(3)
    expect(s.accounts).toEqual([
      { name: "ZCode", count: 2 },
      { name: "elugo770", count: 1 },
      { name: "zclaim3", count: 0 },
    ])
  })
})

describe("分页", () => {
  test("默认每页 20 条，页码夹紧", () => {
    const rows = Array.from({ length: 45 }, (_, i) => i)
    const first = V.paginate(rows, 1, V.PAGE_SIZE)
    expect(first.rows.length).toBe(20)
    expect(first.pages).toBe(3)
    expect(V.paginate(rows, 3, 20).rows.length).toBe(5)
    expect(V.paginate(rows, 99, 20).page).toBe(3)
  })
})

describe("失败原因中文化", () => {
  test("F001 显示中文风险说明", () => {
    const raw = 'captcha failed: {"success":true,"verifyResult":false,"verifyCode":"F001","certifyId":"abc"}'
    expect(V.reasonText(raw)).toBe("疑似攻击请求，风险策略不通过（F001）")
  })
  test("其他验证码码值和接口错误也有中文", () => {
    expect(V.reasonText('captcha failed: {"verifyCode":"F002"}')).toBe("人机验证未通过（F002）")
    expect(V.reasonText("code 1001 target not found")).toBe("服务端不认这个计划（1001）：target not found")
  })
})
