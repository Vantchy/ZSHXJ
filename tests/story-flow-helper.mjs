import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {normalizeFlowProgress, finishFlowDialogue, firstIncompleteFlowStep} from '../public/quest-flow.js';
import {changeQuestStatus} from '../public/task-model.js';
import {completedSceneReviewEntries} from '../public/story-review-model.js';

export const chapter = JSON.parse(execFileSync('python', ['-c',
  'import json; from backend.chapters import BY_ID; print(json.dumps(BY_ID["ch1"]))'], {encoding:'utf8'}));
const story = JSON.parse(fs.readFileSync(new URL('../public/story/ch1.json', import.meta.url), 'utf8'));
Object.assign(chapter, {questTargets:story.questTargets, dialogues:story.dialogues});

export function checkStoryFlow(questId, expectedStepIds) {
  const quest=chapter.quests.side.find(q=>q.id===questId);
  assert.ok(quest, questId);
  assert.deepEqual(quest.steps.map(s=>s.id), expectedStepIds);
  let progress=changeQuestStatus(normalizeFlowProgress(null,quest),'accepted');
  for(const step of quest.steps){
    assert.equal(firstIncompleteFlowStep(progress,quest)?.id, step.id);
    assert.equal(step.condition.type,'dialogue-finished');
    assert.equal(step.condition.boardId, undefined);
    assert.ok(story.dialogues.some(d=>d.id===step.condition.dialogueId));
    const frozen=JSON.stringify(progress);
    assert.deepEqual(finishFlowDialogue(progress,quest,{stepId:step.id,dialogueId:'wrong-ending'}),progress);
    const next=finishFlowDialogue(progress,quest,{stepId:step.id,dialogueId:step.condition.dialogueId});
    assert.equal(JSON.stringify(progress),frozen,'Completion must not mutate the input save');
    assert.equal(next.steps[step.id].status,'done');
    assert.equal(next.steps[step.id].evidence.dialogueId,step.condition.dialogueId);
    progress=next;
  }
  assert.equal(progress.status,'completed');
  assert.equal(firstIncompleteFlowStep(progress,quest),null);
  const saved=JSON.stringify(progress);
  const entries=completedSceneReviewEntries(chapter,quest,progress);
  assert.equal(entries.length,expectedStepIds.length);
  assert.ok(entries.every(e=>e.kind==='dialogue'));
  assert.equal(JSON.stringify(progress),saved,'Review must not mutate saved progress');
  console.log('PASS dialogue-only flow, evidence and read-only review:',questId);
}
