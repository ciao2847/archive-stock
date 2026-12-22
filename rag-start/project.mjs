// Pure projection only. Caller must authorize the record first.
export function projectProduct(p) {
  if (!p?.id || p.merged_into_product_id) return null
  const fields = [['商品',p.name],['SKU',p.sku],['預購款',p.preorder_item_name],['款式',p.style_name],['國家',p.country],['工藝',p.poster_crafts?.join('、')],['尺寸',p.poster_size]]
  const text = fields.map(([key,value]) => key+'：'+(String(value ?? '').trim() || '待確認')).join('\n')
  return {id:p.id,title:[p.name,p.style_name,p.sku].filter(Boolean).join(' · '),text}
}
