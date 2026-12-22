# 題庫測試報告

2026-12-22，由 question-bank-report.mts 產生。不要手改。

## 總覽

通過率只算 ✅ 和 🟡 以及反例；⬜ 尚未實作的問法是待辦，不列入分母。

| | Claude | Antigravity（盲寫） | 合計 |
|---|---|---|---|
| ✅ 問法 | 142/148（96%） | 120/132（91%） | 262/280（94%） |
| 🟡 問法 | 24/33（73%） | 51/66（77%） | 75/99（76%） |
| 追問 | 31/34（91%） | 41/49（84%） | 72/83（87%） |
| 反例 | 72/79（91%） | 79/81（98%） | 151/160（94%） |

⬜ 待辦 277 句，其中 **2 句現在會被認成別的問題而答錯**（見最後一節）。

## 各 action

| action | 狀態 | Claude | Antigravity | 最常被認成 |
|---|---|---|---|---|
| customer.purchases | ✅ | 14/14（100%） | 6/8（75%） | clarify×1、customer.payments×1 |
| customer.payments | ✅ | 15/15（100%） | 6/8（75%） | finance.period×1、delegate_inventory×1 |
| customer.shipping | ✅ | 11/13（85%） | 7/8（88%） | delegate_inventory×3 |
| customer.lookup | ⬜ | 待辦 8 | 待辦 7 | clarify×14、delegate_inventory×1 |
| customer.ranking | ⬜ | 待辦 6 | 待辦 7 | unsupported×12、clarify×1 |
| order.items | ✅ | 8/8（100%） | 6/8（75%） | clarify×2 |
| order.balance | ✅ | 8/8（100%） | 6/8（75%） | orders.unpaid×1、customer.payments×1 |
| order.packing | ✅ | 8/8（100%） | 6/8（75%） | clarify×1、delegate_inventory×1 |
| order.payments | ⬜ | 待辦 7 | 待辦 7 | unsupported×11、delegate_inventory×2 |
| order.source | ⬜ | 待辦 6 | 待辦 7 | unsupported×9、delegate_inventory×2 |
| orders.today | ✅ | 5/7（71%） | 6/7（86%） | delegate_inventory×2、unsupported×1 |
| orders.pending | ✅ | 9/9（100%） | 7/7（100%） |  |
| orders.unpaid | ✅ | 22/22（100%） | 7/7（100%） |  |
| orders.paid | 🟡 | 4/4（100%） | 7/7（100%） |  |
| orders.shipped | 🟡 | 4/4（100%） | 7/7（100%） |  |
| orders.range | ⬜ | 待辦 7 | 待辦 7 | unsupported×13、clarify×1 |
| procurement.current | ✅ | 8/8（100%） | 8/8（100%） |  |
| procurement.unpaid | ✅ | 6/6（100%） | 8/8（100%） |  |
| procurement.previous | ✅ | 5/5（100%） | 8/8（100%） |  |
| procurement.ordered | 🟡 | 3/3（100%） | 7/7（100%） |  |
| product.stock | ✅ | 6/6（100%） | 7/8（88%） | inventory.available×1 |
| product.locations | ✅ | 6/8（75%） | 8/8（100%） | delegate_inventory×1、clarify×1 |
| product.variants | 🟡 | 1/3（33%） | 6/7（86%） | delegate_inventory×3 |
| product.buyers | 🟡 | 2/3（67%） | 4/7（57%） | delegate_inventory×2、clarify×2 |
| product.price | ⬜ | 待辦 5 | 待辦 7 | unsupported×9、delegate_inventory×2 |
| product.labels | ⬜ | 待辦 4 | 待辦 7 | unsupported×8、delegate_inventory×3 |
| inventory.available | ✅ | 7/7（100%） | 6/7（86%） | product.locations×1 |
| inventory.empty | ✅ | 8/8（100%） | 7/7（100%） |  |
| inventory.fanmade | ✅ | 5/5（100%） | 7/7（100%） |  |
| inventory.location | ⬜ | 待辦 6 | 待辦 7 | unsupported×12、delegate_inventory×1 |
| inventory.low | ⬜ | 待辦 5 | 待辦 7 | unsupported×11、delegate_inventory×1 |
| character.products | ✅ | 6/6（100%） | 7/8（88%） | clarify×1 |
| character.stock | ✅ | 4/5（80%） | 6/8（75%） | inventory.available×3 |
| character.works | 🟡 | 3/3（100%） | 4/7（57%） | clarify×2、work.characters×1 |
| character.empty | 🟡 | 0/2（0%） | 4/7（57%） | delegate_inventory×3、product.variants×1 |
| work.products | ✅ | 4/4（100%） | 7/8（88%） | work.stock×1 |
| work.stock | ✅ | 3/4（75%） | 8/8（100%） | inventory.available×1 |
| work.characters | 🟡 | 1/2（50%） | 5/7（71%） | clarify×2、delegate_inventory×1 |
| work.empty | 🟡 | 0/2（0%） | 5/7（71%） | delegate_inventory×4 |
| finance.history | ✅ | 5/6（83%） | 6/7（86%） | unsupported×1、finance.period×1 |
| finance.period | 🟡 | 4/4（100%） | 7/7（100%） |  |
| finance.unsettled | 🟡 | 2/3（67%） | 5/7（71%） | finance.period×2、delegate_inventory×1 |
| finance.cost | ⬜ | 待辦 4 | 待辦 0 | unsupported×3、delegate_inventory×1 |
| stall.today | ⬜ | 待辦 5 | 待辦 7 | unsupported×11、delegate_inventory×1 |
| stall.top | ⬜ | 待辦 5 | 待辦 7 | unsupported×7、delegate_inventory×4 |
| stall.orders | ⬜ | 待辦 4 | 待辦 7 | unsupported×11 |
| bundle.status | ⬜ | 待辦 5 | 待辦 7 | unsupported×10、delegate_inventory×2 |
| bundle.unpaid | ⬜ | 待辦 3 | 待辦 7 | unsupported×9、delegate_inventory×1 |
| form.open | ⬜ | 待辦 4 | 待辦 7 | unsupported×9、delegate_inventory×2 |
| form.submissions | ⬜ | 待辦 4 | 待辦 7 | unsupported×8、delegate_inventory×2 |
| fanmade.orders | ⬜ | 待辦 4 | 待辦 7 | unsupported×11 |
| fanmade.unpaid | ⬜ | 待辦 3 | 待辦 7 | unsupported×9、orders.unpaid×1 |
| packing.addons | ⬜ | 待辦 4 | 待辦 7 | unsupported×10、clarify×1 |

## 失敗：✅ 和 🟡（53）

| ID | 來源 | 種類 | 問題 | 預期 | 實際 |
|---|---|---|---|---|---|
| CQ-037 | claude | phrasing | 賴瑞的東西出了嗎 | customer.shipping | delegate_inventory |
| CQ-041 | claude | phrasing | 賴瑞的貨到哪了 | customer.shipping | delegate_inventory |
| CQ-123 | claude | phrasing | 今天有人下單嗎 | orders.today | unsupported |
| CQ-124 | claude | phrasing | 今天的單 | orders.today | delegate_inventory |
| CQ-232 | claude | phrasing | 去哪拿波奇塔鑰匙圈 | product.locations | delegate_inventory |
| CQ-235 | claude | followup | 在哪 | product.locations | clarify |
| CQ-236 | claude | phrasing | 波奇塔鑰匙圈有哪些款 | product.variants | delegate_inventory |
| CQ-237 | claude | phrasing | 有幾種版本 | product.variants | delegate_inventory |
| CQ-241 | claude | phrasing | 波奇塔鑰匙圈賣給誰了 | product.buyers | delegate_inventory |
| CQ-303 | claude | followup | 哪些還有貨 | character.stock | inventory.available |
| CQ-312 | claude | phrasing | 電次哪些缺貨 | character.empty | delegate_inventory |
| CQ-313 | claude | phrasing | 電次賣完的有哪些 | character.empty | delegate_inventory |
| CQ-320 | claude | followup | 哪些有貨 | work.stock | inventory.available |
| CQ-326 | claude | phrasing | 這部有誰 | work.characters | clarify |
| CQ-327 | claude | phrasing | 星海來信缺貨的有哪些 | work.empty | delegate_inventory |
| CQ-328 | claude | phrasing | 星海來信賣完的 | work.empty | delegate_inventory |
| CQ-333 | claude | phrasing | 上期賺多少 | finance.history | unsupported |
| CQ-344 | claude | phrasing | 還沒入帳的訂單 | finance.unsettled | finance.period |
| BP-005 | antigravity | phrasing | 幫我撈一下小晴訂過的全部品項 | customer.purchases | clarify |
| BP-009 | antigravity | followup | 那他總共訂了哪幾樣？ | customer.purchases | customer.payments |
| BP-012 | antigravity | phrasing | 他的入帳跟尾款狀況 | customer.payments | finance.period |
| BP-013 | antigravity | phrasing | 這個人錢到底匯齊了沒啦？ | customer.payments | delegate_inventory |
| BP-030 | antigravity | followup | 還有哪幾單沒出？ | customer.shipping | delegate_inventory |
| BP-052 | antigravity | phrasing | 訂單內容 | order.items | clarify |
| BP-053 | antigravity | phrasing | 幫我列出 O4 的全部商品品項 | order.items | clarify |
| BP-062 | antigravity | phrasing | 訂單欠款 | order.balance | orders.unpaid |
| BP-063 | antigravity | phrasing | 幫我算一下 O1 還差多少未付 | order.balance | customer.payments |
| BP-071 | antigravity | phrasing | 這筆貨到底包完沒啊？ | order.packing | clarify |
| BP-073 | antigravity | phrasing | 幫我查一下 O2 的理貨包裝情況 | order.packing | delegate_inventory |
| BP-098 | antigravity | phrasing | 今天進來了幾張單（不含取消） | orders.today | delegate_inventory |
| BP-199 | antigravity | followup | 現貨剩幾張？ | product.stock | inventory.available |
| BP-212 | antigravity | phrasing | 這個圖還有出別的工藝版嗎？ | product.variants | delegate_inventory |
| BP-220 | antigravity | phrasing | 這款商品的購買買家名單 | product.buyers | clarify |
| BP-221 | antigravity | phrasing | 這個到底都是誰訂的啊？ | product.buyers | delegate_inventory |
| BP-222 | antigravity | phrasing | 購買名單 | product.buyers | clarify |
| BP-248 | antigravity | phrasing | 現在架上還有啥有貨可以賣啊？ | inventory.available | product.locations |
| BP-300 | antigravity | followup | 他有哪些周邊？ | character.products | clarify |
| BP-309 | antigravity | followup | 哪些還有貨？ | character.stock | inventory.available |
| BP-310 | antigravity | followup | 現貨剩幾張幾個？ | character.stock | inventory.available |
| BP-313 | antigravity | phrasing | 這個角色是哪一部片出來的啊？ | character.works | clarify |
| BP-315 | antigravity | phrasing | 幫我查一下小藍登場過的作品 | character.works | work.characters |
| BP-319 | antigravity | followup | 他是哪部作品的？ | character.works | clarify |
| BP-320 | antigravity | phrasing | 夏日航線的小藍有哪些款式已經缺貨了？ | character.empty | product.variants |
| BP-322 | antigravity | phrasing | 小藍有哪幾款賣光了沒貨啊？ | character.empty | delegate_inventory |
| BP-324 | antigravity | phrasing | 幫我列出這個角色庫存為零的商品 | character.empty | character.stock |
| BP-338 | antigravity | followup | 這部出了哪幾樣？ | work.products | work.stock |
| BP-351 | antigravity | phrasing | 星海來信裡面有誰啊？ | work.characters | delegate_inventory |
| BP-353 | antigravity | phrasing | 幫我列出夏日航線已確認的角色 | work.characters | clarify |
| BP-360 | antigravity | phrasing | 星海來信有哪幾款沒貨了呀？ | work.empty | delegate_inventory |
| BP-363 | antigravity | phrasing | 夏日航線那些商評卻獲了 | work.empty | delegate_inventory |
| BP-367 | antigravity | phrasing | 上一個雙月結算期的營收是多少？ | finance.history | finance.period |
| BP-385 | antigravity | phrasing | 目前還有哪些訂單尚未納入結算？ | finance.unsettled | finance.period |
| BP-387 | antigravity | phrasing | 還有哪幾筆單子沒結掉啊？ | finance.unsettled | delegate_inventory |

## 失敗：反例（9）

| ID | 來源 | 種類 | 問題 | 預期 | 實際 |
|---|---|---|---|---|---|
| CQ-010 | claude | contrast | 賴瑞還沒拿到哪些 | customer.shipping | delegate_inventory |
| CQ-011 | claude | contrast | 賴瑞想買什麼 | not_understood | customer.purchases |
| CQ-027 | claude | contrast | 我欠賴瑞多少 | not_understood | customer.payments |
| CQ-272 | claude | contrast | 電次缺貨的 | character.empty | delegate_inventory |
| CQ-302 | claude | contrast | 小藍的商品 | clarify | delegate_inventory |
| CQ-308 | claude | contrast | 電次哪些缺貨 | character.empty | delegate_inventory |
| CQ-324 | claude | contrast | 星海來信缺貨的 | work.empty | delegate_inventory |
| BP-335 | antigravity | contrast | 星海來信有哪些已經賣完缺貨的？ | work.empty | delegate_inventory |
| BP-345 | antigravity | contrast | 夏日航線有哪些已經缺貨了？ | work.empty | delegate_inventory |

## ⬜ 尚未實作但現在會答錯（2）

| ID | 來源 | 種類 | 問題 | 預期 | 實際 |
|---|---|---|---|---|---|
| CQ-109 | claude | followup | 付了幾次 | order.payments | customer.payments |
| BP-483 | antigravity | followup | 裡面誰還沒付？ | fanmade.unpaid | orders.unpaid |
