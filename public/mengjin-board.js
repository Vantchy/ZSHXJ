/** Chapter-one teaching jade board. One unobtrusive 「跳过」 action beside 确定/继续. */
import {verifySchoolAnswers} from './mengjin-school-board.js';
import {verifyTaosiAnswers} from './taosi-teaching-board.js';
import {verifyYanweiAnswers} from './yanwei-teaching-board.js';
import {mountYinCarryBoard} from './yin-carry-board.js';
import {mountTeachingJadeQuiz} from './teaching-jade-quiz.js?v=jade-reviewed-6';

const RESOURCE='/scene-activities/mengjin-teaching-boards.json';
const REVIEWED_RESOURCE='/scene-activities/revised-teaching-quiz.json';
const STATIONS=Object.freeze({
  'mengjin-jade-courtyard':335,
  'mengjin-diviner-residence':325,
  'mengjin-school-courtyard':315,
  'taosi-old-academy':446,
  'taosi-old-academy-return':446,
  'yanwei-riverside-day':318,
  'yanwei-riverside-night':318,
  'yin-jingbo-peach-cla':446,
});
export const boardStationForLocation=id=>STATIONS[id]??null;
export function expectedJadeAnswers(spec){
  const index=Number.parseInt(spec.readCode,2);
  const offered=spec.offerings[index%spec.offerings.length];
  const write=spec.villages.indexOf(spec.writeVillage)*spec.offerings.length+
    spec.offerings.indexOf(spec.writeOffering);
  return {
    bits:Math.ceil(Math.log2(spec.villages.length*spec.offerings.length)),
    decodedOffering:offered,
    encoded:write.toString(2).padStart(spec.bitCount,'0'),
  };
}
export function verifyTeachingAnswers(boardId,answers,rules){
  if(boardId===rules.jade.id){
    const expected=expectedJadeAnswers(rules.jade);
    return answers.bits===expected.bits &&
      answers.decodedOffering===expected.decodedOffering &&
      answers.encoded===expected.encoded;
  }
  if(boardId===rules.diviner.id){
    const wanted=rules.diviner.patterns;
    return Array.isArray(answers.seen)&&answers.seen.length===wanted.length&&
      wanted.every(value=>answers.seen.includes(value));
  }
  if(rules.school&&Object.values(rules.school).some(spec=>spec.id===boardId))
    return verifySchoolAnswers(boardId,answers,rules.school);
  if(rules.taosi&&Object.values(rules.taosi).some(spec=>spec.id===boardId))
    return verifyTaosiAnswers(boardId,answers,rules.taosi);
  if(rules.yanwei&&Object.values(rules.yanwei).some(spec=>spec.id===boardId))
    return verifyYanweiAnswers(boardId,answers,rules.yanwei);
  return false;
}
export function ensureMengjinStylesheet(){
  if(document.querySelector('link[data-mengjin-board]'))return;
  const link=document.createElement('link');
  link.rel='stylesheet';link.href='/mengjin-story.css?v=4';
  link.dataset.mengjinBoard='true';document.head.append(link);
}
export function ensureReviewedBoardStyles(){
  if(document.querySelector('link[data-reviewed-jade]'))return;
  const link=document.createElement('link');
  link.rel='stylesheet';
  link.href='/teaching-jade-materials.css?v=jade-reviewed-6';
  link.dataset.reviewedJade='true';document.head.append(link);
}

export async function mountMengjinBoard({
  host,boardId,onSolved,onClose,readonly=false
}){
  ensureMengjinStylesheet();
  ensureReviewedBoardStyles();
  const [rulesResponse,bankResponse]=await Promise.all([
    fetch(RESOURCE,{cache:'no-store'}),
    fetch(REVIEWED_RESOURCE,{cache:'no-store'}),
  ]);
  if(!rulesResponse.ok||!bankResponse.ok)
    throw new Error('审改题库或原教学配置加载失败，请检查覆盖文件是否齐全。');
  const [rules,bank]=await Promise.all([rulesResponse.json(),bankResponse.json()]);
  const mounted=mountTeachingJadeQuiz({
    host,boardId,rules,bank,onSolved,onClose,readonly,
  });
  // In review/read-only mode, do not offer a way to update quest progress.
  if(readonly)return mounted;

  const footer=host.querySelector('.mj-jade-quiz-footer');
  if(!footer)return mounted;
  const confirm=footer.querySelector('.mj-jade-quiz-confirm');
  if(!confirm)return mounted;
  const skip=document.createElement('button');
  skip.type='button';
  // Use the EXACT same jade quiz button class as 确定 / 继续.
  // Therefore both share the same font size, color, weight and gold hover.
  skip.className='mj-jade-quiz-confirm mj-jade-quiz-skip';
  skip.textContent='跳过';
  skip.setAttribute('aria-label','跳过教学题目');
  // Keep the normal rightmost primary action in its original place.
  // Confirm is LEFT, Skip is RIGHT. Keep both full-size jade ink labels.
  confirm.after(skip);
  // Quiet Skip: exact same normal ink as 确定, without its GOLD hover glow.
  // Inline !important beats the reviewed jade stylesheet on all interaction
  // states; it doesn't modify other quiz choices or the regular confirm.
  skip.style.setProperty('color','#303936','important');
  skip.style.setProperty('text-shadow','0 1px 0 rgba(249,248,235,.35)','important');
  skip.style.setProperty('background','none','important');
  skip.style.setProperty('box-shadow','none','important');
  skip.style.setProperty('filter','none','important');
  skip.style.setProperty('animation','none','important');
  skip.style.setProperty('transition','none','important');
  let sending=false;
  skip.addEventListener('click',async()=>{
    if(sending || !footer.isConnected)return;
    sending=true;skip.disabled=true;
    try{
      // Explicitly recorded as skipped, NOT a correct quiz answer or score.
      // The next authored dialogue will still be read as usual.
      await onSolved?.({boardId,skipped:true});
      mounted.close();
    }catch(error){
      sending=false;skip.disabled=false;
      console.error('教学题板跳过保存失败',error);
      const feedback=footer.querySelector('.mj-jade-quiz-feedback');
      if(feedback)feedback.textContent='保存失败，请重试';
    }
  });
  return mounted;
}
