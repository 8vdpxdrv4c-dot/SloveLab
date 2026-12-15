import { paperStage, clamp01 } from './paper-stage.js';

const teal = '#16766c';
const gray = '#a0a6a4';
const amber = '#c27626';
const originalFill = '#e2e7e4';
const outline = '#75847f';

export function buildSuccessiveDiscount({ originalPrice, memberRate, cardRate }) {
  const memberPrice = originalPrice * (100 - memberRate) / 100;
  const finalPrice = memberPrice * (100 - cardRate) / 100;
  const format = new Intl.NumberFormat('zh-CN', { useGrouping: false, maximumFractionDigits: 2 });
  const money = amount => format.format(amount) + ' 元';

  const left = 80;
  const right = 920;
  const priceX = amount => left + (right - left) * amount / originalPrice;
  const memberEnd = priceX(memberPrice);
  const finalEnd = priceX(finalPrice);
  const currentY = 330;
  const currentHeight = 80;
  const originalY = 671;
  const originalHeight = 64;

  return paperStage({
    name: 'successive-discount',
    initial: { member: 0, card: 0, basis: 0, compare: 0, result: 0 },
    anchors: {
      original: [left + 18, originalY + originalHeight],
      member: [right, currentY],
      basis: [left + 18, 220],
      card: [memberEnd, currentY + currentHeight],
      saving: [finalEnd, originalY + originalHeight],
    },
    draw({ ctx, tag, path, anchor }, { member, card, basis, compare, result }) {
      const firstTip = right + (memberEnd - right) * member;
      const priceTip = firstTip + (finalEnd - memberEnd) * card;

      ctx.fillStyle = teal;
      ctx.fillRect(left, currentY, priceTip - left, currentHeight);
      ctx.fillStyle = amber;
      ctx.fillRect(priceTip, currentY, firstTip - priceTip, currentHeight);
      ctx.fillStyle = gray;
      ctx.fillRect(firstTip, currentY, right - firstTip, currentHeight);
      ctx.strokeStyle = outline;
      ctx.lineWidth = 3;
      ctx.strokeRect(left, currentY, right - left, currentHeight);

      ctx.fillStyle = originalFill;
      ctx.fillRect(left, originalY, right - left, originalHeight);
      const highlighted = finalEnd + (right - finalEnd) * compare;
      ctx.fillStyle = amber;
      ctx.fillRect(finalEnd, originalY, Math.min(highlighted, memberEnd) - finalEnd, originalHeight);
      ctx.fillStyle = gray;
      ctx.fillRect(memberEnd, originalY, Math.max(0, highlighted - memberEnd), originalHeight);
      ctx.strokeRect(left, originalY, right - left, originalHeight);
      tag('original', '原价 ' + money(originalPrice) + ' · 100%', 435, 610, 50);

      if (member === 0) {
        tag('price', '当前价 ' + money(originalPrice), 410, 278, 55);
      } else if (member === 1 && card === 0) {
        tag('price', '会员价 ' + money(memberPrice), 410, 278, 55);
      } else if (card === 1) {
        tag('price', '实付 ' + money(finalPrice), 410, 278, 55);
      }

      const memberCut = (right + memberEnd) / 2;
      const showMemberCut = clamp01((member - 0.65) / 0.35);
      path([[memberCut, 410], [memberCut, 451], [847, 478]], outline, 5, showMemberCut);
      tag('member-cut', '减 ' + money(originalPrice - memberPrice), 847, 512, 42, showMemberCut);

      const cardCut = (memberEnd + finalEnd) / 2;
      const showCardCut = clamp01((card - 0.65) / 0.35);
      path([[cardCut, 410], [cardCut - 40, 455], [610, 478]], amber, 5, showCardCut);
      tag('card-cut', '再减 ' + money(memberPrice - finalPrice), 610, 512, 42, showCardCut);

      path([[left, 234], [left, 220], [memberEnd, 220], [memberEnd, 234]], teal, 6, basis);
      tag('basis', '第二次优惠的 100%', (left + memberEnd) / 2, 166, 54, basis);
      path([[finalEnd, 755], [finalEnd, 775], [right, 775], [right, 755]], amber, 6, compare);
      const showTotal = clamp01((compare - 0.65) / 0.35);
      tag('total', '共减 ' + money(originalPrice - finalPrice), 765, 825, 50, showTotal);
      const discountPercent = (originalPrice - finalPrice) / originalPrice * 100;
      tag('percentage', '占原价 ' + format.format(discountPercent) + '%', 765, 895, 50, result);

      anchor('member', firstTip, currentY);
      anchor('card', priceTip, currentY + currentHeight);
    },
  });
}