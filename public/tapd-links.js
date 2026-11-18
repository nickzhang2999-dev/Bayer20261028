/* Shared URL rules for PO clause links. No business data is stored in the browser. */
(function(root){
  'use strict';
  function normalize(value) {
    const text = String(value ?? '').trim();
    if (!text) return '';
    if (text.length > 2048 || /\s/.test(text) || !/^https?:\/\//i.test(text)) throw Error('请输入完整的 http:// 或 https:// 链接（最多 2048 字符）');
    let url;
    try { url = new URL(text); } catch { throw Error('链接格式不正确，请检查后重试'); }
    if (!url.hostname || url.username || url.password) throw Error('链接不能包含账号或密码');
    return text;
  }
  function withLink(node, previous, value) {
    return {...previous, label:previous?.label ?? node.label, scope:previous?.scope ?? node.quote?.scope ?? '',
      status:previous?.status ?? node.delivery.status, reason:previous?.reason ?? node.delivery.reason ?? '', tapdUrl:normalize(value)};
  }
  function read(previous) {
    if (Array.isArray(previous?.tapdUrls)) return [...previous.tapdUrls];
    return previous?.tapdUrl ? [previous.tapdUrl] : [];
  }
  function withLinks(node, previous, values) {
    const urls = values.map(normalize).filter(Boolean);
    const next = withLink(node, previous, '');
    delete next.tapdUrl;
    return {...next, tapdUrls:urls};
  }
  root.TapdLinks = {normalize, withLink, read, withLinks};
})(typeof module === 'object' ? module.exports : window);
