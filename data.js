// Y3T Pro Default Data, Exercise Library & Coaching Engine

const DAYS = [
  { id: 'mon', label: '월 Push A', short: 'Push A' },
  { id: 'tue', label: '화 Pull A', short: 'Pull A' },
  { id: 'wed', label: '수 Legs A', short: 'Legs A' },
  { id: 'thu', label: '목 Push B', short: 'Push B' },
  { id: 'fri', label: '금 Pull B', short: 'Pull B' },
  { id: 'sat', label: '토 Legs B', short: 'Legs B' },
  { id: 'sun', label: '일 자유', short: '자유' },
];

const WEEK_META = {
  1: {
    name: '1주차 헤비',
    desc: '다관절 위주 · 6~10회 · 무겁게 · RPE 8 안팎 · 휴식 길게',
    repRange: [6, 10],
    targetRpe: 8,
  },
  2: {
    name: '2주차 중반복',
    desc: '10~15회 · 슈퍼세트로 펌핑 · RPE 8.5~9 · 휴식 중간',
    repRange: [10, 15],
    targetRpe: 9,
  },
  3: {
    name: '3주차 고강도',
    desc: '15~30회 · 드롭/레스트포즈 · 마지막 세트는 한계까지(RPE 10)',
    repRange: [15, 25],
    targetRpe: 10,
  },
};

const MUSCLE_GROUPS = [
  '가슴', '등', '어깨', '옆어깨', '뒷어깨',
  '이두', '삼두', '대퇴사두', '햄스트링', '둔근', '종아리', '복근',
];

const EXERCISE_LIBRARY = [
  // 가슴
  { name: '스미스 인클라인 프레스 (30°)', cat: '가슴', primary: '가슴', secondary: ['어깨', '삼두'] },
  { name: '재머암 체스트프레스', cat: '가슴', primary: '가슴', secondary: ['삼두', '어깨'] },
  { name: '케이블 크로스오버 (하이→로우)', cat: '가슴', primary: '가슴', secondary: [] },
  { name: '케이블 플라이 (로우→하이)', cat: '가슴', primary: '가슴', secondary: ['어깨'] },
  { name: '덤벨 인클라인 프레스', cat: '가슴', primary: '가슴', secondary: ['어깨', '삼두'] },
  { name: '바벨 벤치프레스', cat: '가슴', primary: '가슴', secondary: ['삼두', '어깨'] },
  { name: '머신 체스트프레스', cat: '가슴', primary: '가슴', secondary: ['삼두'] },
  { name: '펙덱 플라이', cat: '가슴', primary: '가슴', secondary: [] },
  { name: '딥스 (가슴 위주)', cat: '가슴', primary: '가슴', secondary: ['삼두'] },
  // 등
  { name: '케이블 랫풀다운', cat: '등', primary: '등', secondary: ['이두'] },
  { name: '케이블 시티드 로우', cat: '등', primary: '등', secondary: ['이두', '뒷어깨'] },
  { name: '재머암 로우', cat: '등', primary: '등', secondary: ['이두', '뒷어깨'] },
  { name: '하프닐링 원암 랫풀다운', cat: '등', primary: '등', secondary: ['이두'] },
  { name: '케이블 스트레이트암 풀다운', cat: '등', primary: '등', secondary: [] },
  { name: '바벨 로우', cat: '등', primary: '등', secondary: ['이두', '햄스트링'] },
  { name: '덤벨 원암 로우', cat: '등', primary: '등', secondary: ['이두'] },
  { name: '어시스트 풀업', cat: '등', primary: '등', secondary: ['이두'] },
  { name: '체스트 서포티드 로우', cat: '등', primary: '등', secondary: ['뒷어깨'] },
  // 어깨
  { name: '덤벨 숄더프레스 (시티드)', cat: '어깨', primary: '어깨', secondary: ['삼두'] },
  { name: '덤벨 아놀드프레스', cat: '어깨', primary: '어깨', secondary: ['삼두', '옆어깨'] },
  { name: '케이블 사이드 레터럴 (케이블 몸 뒤로)', cat: '어깨', primary: '옆어깨', secondary: [] },
  { name: '케이블 원암 레터럴', cat: '어깨', primary: '옆어깨', secondary: [] },
  { name: '덤벨 사이드 레터럴 레이즈', cat: '어깨', primary: '옆어깨', secondary: [] },
  { name: '케이블 페이스풀', cat: '어깨', primary: '뒷어깨', secondary: ['등'] },
  { name: '케이블 리어델트 플라이', cat: '어깨', primary: '뒷어깨', secondary: [] },
  { name: '머신 숄더프레스', cat: '어깨', primary: '어깨', secondary: ['삼두'] },
  // 이두
  { name: '프리처 컬 (EZ바 또는 케이블)', cat: '이두', primary: '이두', secondary: [] },
  { name: '덤벨 해머컬', cat: '이두', primary: '이두', secondary: [] },
  { name: '케이블 베이지안 컬 (케이블을 몸 뒤에)', cat: '이두', primary: '이두', secondary: [] },
  { name: '덤벨 인클라인 컬', cat: '이두', primary: '이두', secondary: [] },
  { name: '바벨 컬', cat: '이두', primary: '이두', secondary: [] },
  // 삼두
  { name: '케이블 오버헤드 트라이셉스 익스텐션', cat: '삼두', primary: '삼두', secondary: [] },
  { name: '케이블 원암 오버헤드 익스텐션', cat: '삼두', primary: '삼두', secondary: [] },
  { name: '케이블 로프 푸시다운', cat: '삼두', primary: '삼두', secondary: [] },
  { name: 'EZ바 라잉 트라이셉스 익스텐션', cat: '삼두', primary: '삼두', secondary: [] },
  // 하체
  { name: '스미스 스쿼트 (발 어깨너비)', cat: '하체', primary: '대퇴사두', secondary: ['둔근'] },
  { name: '스미스 스쿼트 (발 앞으로)', cat: '하체', primary: '대퇴사두', secondary: ['둔근'] },
  { name: '스미스 루마니안 데드리프트', cat: '하체', primary: '햄스트링', secondary: ['둔근'] },
  { name: '시티드 레그 컬 (없으면 라잉)', cat: '하체', primary: '햄스트링', secondary: [] },
  { name: '레그 익스텐션 (상체 뒤로 기대기)', cat: '하체', primary: '대퇴사두', secondary: [] },
  { name: '스미스 카프레이즈 (스텝 위)', cat: '하체', primary: '종아리', secondary: [] },
  { name: '레그 프레스', cat: '하체', primary: '대퇴사두', secondary: ['둔근'] },
  { name: '불가리안 스플릿 스쿼트', cat: '하체', primary: '대퇴사두', secondary: ['둔근'] },
  { name: '힙 쓰러스트', cat: '하체', primary: '둔근', secondary: ['햄스트링'] },
  // 복근
  { name: '케이블 크런치', cat: '복근', primary: '복근', secondary: [] },
  { name: '행잉 레그레이즈', cat: '복근', primary: '복근', secondary: [] },
  { name: '플랭크', cat: '복근', primary: '복근', secondary: [] },
];

function mkEx(id, name, muscle, warmups, sets, repMin, repMax, rpe, rest, cue = '', opts = {}) {
  return {
    id, name, muscle, warmups, sets, repMin, repMax, rpe, rest, cue,
    supersetNext: !!opts.supersetNext,
    restPause: !!opts.restPause,
    dropLast: !!opts.dropLast,
  };
}

function buildDefaultRoutines() {
  const w1 = {
    mon: [
      mkEx('m1', '스미스 인클라인 프레스 (30°)', '윗가슴', 2, 3, 6, 8, '8', 105, '윗가슴까지 내리고 반동 없이'),
      mkEx('m2', '덤벨 숄더프레스 (시티드)', '어깨', 1, 3, 6, 10, '8', 90, '팔꿈치 약간 앞으로 모아 안정적으로'),
      mkEx('m3', '케이블 크로스오버 (하이→로우)', '가슴', 0, 2, 8, 12, '8~9', 60, '가장 벌어진 자세에서 1초 멈춤'),
      mkEx('m4', '케이블 사이드 레터럴 (케이블 몸 뒤로)', '옆어깨', 0, 3, 10, 12, '9', 45, '어깨 으쓱 없이 옆으로 밀어내기'),
      mkEx('m5', '케이블 오버헤드 트라이셉스 익스텐션', '삼두(장두)', 0, 3, 8, 10, '8~9', 60, '팔꿈치를 머리 옆에 두고 끝까지 늘리기'),
    ],
    tue: [
      mkEx('t1', '케이블 랫풀다운', '광배', 2, 3, 6, 8, '8', 105, '가슴을 열고 팔꿈치를 골반 쪽으로'),
      mkEx('t2', '케이블 시티드 로우', '등 두께', 1, 3, 8, 10, '8', 90, '견갑을 모으며 배꼽 쪽으로 당기기'),
      mkEx('t3', '케이블 페이스풀', '뒷어깨', 0, 3, 12, 15, '9', 45, '이마 높이로 당기며 외회전'),
      mkEx('t4', '프리처 컬 (EZ바 또는 케이블)', '이두', 0, 3, 8, 10, '8~9', 60, '이완 구간 천천히 컨트롤'),
      mkEx('t5', '덤벨 해머컬', '상완근·이두', 0, 2, 10, 12, '9', 45, '반동 없이 팔꿈치 고정'),
    ],
    wed: [
      mkEx('w1', '스미스 스쿼트 (발 어깨너비)', '대퇴사두', 2, 3, 6, 8, '8', 105, '발을 몸통 바로 아래에 두고 허벅지가 평행 이하까지'),
      mkEx('w2', '스미스 루마니안 데드리프트', '햄스트링·둔근', 1, 3, 6, 8, '8', 105, '허리 중립 유지, 햄스트링 최대 신장'),
      mkEx('w3', '시티드 레그 컬 (없으면 라잉)', '햄스트링', 0, 3, 8, 10, '9', 0, '수축 지점에서 1초 정지', { supersetNext: true }),
      mkEx('w4', '레그 익스텐션 (상체 뒤로 기대기)', '대퇴사두', 0, 3, 10, 12, '9', 60, '끝까지 펴고 천천히 내리기'),
      mkEx('w5', '스미스 카프레이즈 (스텝 위)', '종아리', 0, 3, 8, 12, '9', 45, '바닥에서 1초 스트레칭'),
    ],
    thu: [
      mkEx('th1', '재머암 체스트프레스', '가슴', 2, 3, 6, 8, '8', 120, '가슴 중앙 수축 집중'),
      mkEx('th2', '덤벨 아놀드프레스', '어깨', 1, 3, 8, 10, '8', 90, '회전하며 부드럽게 밀어 올리기'),
      mkEx('th3', '케이블 플라이 (로우→하이)', '가슴', 0, 2, 10, 12, '8~9', 60, '윗가슴 라인 따라 모으기'),
      mkEx('th4', '케이블 원암 레터럴', '옆어깨', 0, 3, 10, 12, '9', 45, '일정한 텐션 유지'),
      mkEx('th5', '케이블 원암 오버헤드 익스텐션', '삼두(장두)', 0, 3, 8, 10, '8~9', 60, '팔꿈치 고정, 최대 신장'),
    ],
    fri: [
      mkEx('f1', '재머암 로우', '등 두께', 2, 3, 6, 8, '8', 120, '강하게 당기고 1초 수축'),
      mkEx('f2', '하프닐링 원암 랫풀다운', '광배', 1, 3, 8, 10, '8', 75, '광배 하부까지 깊게 당기기'),
      mkEx('f3', '케이블 스트레이트암 풀다운', '광배', 0, 2, 10, 12, '9', 60, '팔을 곧게 펴고 광배로 누르기'),
      mkEx('f4', '케이블 베이지안 컬 (케이블을 몸 뒤에)', '이두(장두)', 0, 3, 8, 10, '8~9', 0, '어깨 뒤로 팔 고정 후 최대 신장', { supersetNext: true }),
      mkEx('f5', '케이블 리어델트 플라이', '뒷어깨', 0, 3, 12, 15, '9', 60, '승모 개입 최소화'),
    ],
    sat: [
      mkEx('s1', '스미스 스쿼트 (발 앞으로)', '대퇴사두', 2, 3, 6, 8, '8', 120, '무릎 부담 줄이며 대퇴사두 집중'),
      mkEx('s2', '시티드 레그 컬 (없으면 라잉)', '햄스트링', 1, 3, 6, 10, '8~9', 75, '강한 수축 후 천천히 이완'),
      mkEx('s3', '레그 익스텐션 (상체 뒤로 기대기)', '대퇴사두', 0, 2, 10, 12, '9', 60, '대퇴직근 신장 강조'),
      mkEx('s4', '스미스 카프레이즈 (스텝 위)', '종아리', 0, 3, 8, 12, '9', 45, '최대 가동범위'),
    ],
    sun: [],
  };

  // Week 2: Moderate 10-15 reps + supersets on isolation pairs
  const w2 = JSON.parse(JSON.stringify(w1));
  Object.keys(w2).forEach((d) => {
    w2[d].forEach((ex, idx, arr) => {
      ex.repMin = Math.min(12, ex.repMin + 4);
      ex.repMax = Math.min(15, ex.repMax + 5);
      ex.rpe = '8.5~9';
      ex.rest = Math.max(45, ex.rest - 15);
      if (idx === arr.length - 2 && arr.length >= 4 && !ex.supersetNext) {
        ex.supersetNext = true;
        ex.rest = 0;
      }
    });
  });

  // Week 3: High intensity 15-25 reps + rest-pause & drop sets
  const w3 = JSON.parse(JSON.stringify(w1));
  Object.keys(w3).forEach((d) => {
    w3[d].forEach((ex, idx, arr) => {
      ex.repMin = 15;
      ex.repMax = 25;
      ex.rpe = '9~10';
      ex.rest = Math.max(45, ex.rest - 30);
      if (idx <= 1) ex.restPause = true;
      if (idx >= 2) ex.dropLast = true;
      if (idx === arr.length - 2 && arr.length >= 4) {
        ex.supersetNext = true;
        ex.rest = 0;
      }
    });
  });

  return { 1: w1, 2: w2, 3: w3 };
}

// 1RM Estimation (Epley)
function calc1RM(weight, reps) {
  const w = parseFloat(weight);
  const r = parseInt(reps, 10);
  if (!w || !r || w <= 0 || r <= 0) return 0;
  if (r === 1) return Math.round(w * 10) / 10;
  return Math.round(w * (1 + r / 30) * 10) / 10;
}

// Round to nearest 2.5kg
function round25(val) {
  return Math.max(2.5, Math.round(val / 2.5) * 2.5);
}

// Auto warmup weights based on target working weight
function calcWarmupWeights(targetWeight, count) {
  const w = parseFloat(targetWeight);
  if (!w || w <= 0 || count <= 0) return [];
  if (count === 1) return [{ kg: round25(w * 0.65), reps: 6 }];
  if (count === 2) return [
    { kg: round25(w * 0.5), reps: 8 },
    { kg: round25(w * 0.78), reps: 4 },
  ];
  return [
    { kg: round25(w * 0.45), reps: 8 },
    { kg: round25(w * 0.7), reps: 5 },
    { kg: round25(w * 0.85), reps: 2 },
  ].slice(0, count);
}

// Find muscle info for an exercise name
function getMuscleInfo(exName, fallbackLabel = '') {
  const found = EXERCISE_LIBRARY.find((e) => e.name === exName);
  if (found) return { primary: found.primary, secondary: found.secondary };
  const map = [
    ['가슴', '가슴'], ['광배', '등'], ['등', '등'], ['옆', '옆어깨'], ['뒷어깨', '뒷어깨'],
    ['어깨', '어깨'], ['이두', '이두'], ['상완', '이두'], ['삼두', '삼두'],
    ['대퇴', '대퇴사두'], ['햄스트링', '햄스트링'], ['둔근', '둔근'], ['종아리', '종아리'], ['복근', '복근'],
  ];
  for (const [k, v] of map) {
    if ((fallbackLabel + exName).includes(k)) return { primary: v, secondary: [] };
  }
  return { primary: '가슴', secondary: [] };
}
