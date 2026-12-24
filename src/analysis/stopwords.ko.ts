/**
 * Words a morphological analyser correctly labels as nouns but which say
 * nothing about a conversation.
 *
 * v1 had no stopword list at all — grep for `stopword|불용어|조사` across the
 * whole repository returns nothing — so its keyword chart was topped by
 * 그냥 / 진짜 / 근데 and by the same stem repeated with five different particles.
 */
export const STOPWORDS: ReadonlySet<string> = new Set([
  // 대명사·지시어
  "나", "저", "너", "우리", "저희", "너희", "니", "내", "제", "걔", "얘", "쟤",
  "그것", "이것", "저것", "거기", "여기", "저기", "이거", "그거", "저거", "머",
  "누구", "무엇", "어디", "언제", "어떻게",
  // 의존명사·형식명사
  "것", "거", "수", "때", "듯", "만큼", "정도", "번", "개", "명", "분", "쪽",
  "중", "간", "지", "채", "김", "바", "터", "축", "따름", "나름", "뿐", "데",
  "점", "편", "적", "면", "등", "및", "겸", "차", "측", "내", "외",
  // 시간 단위
  "년", "월", "일", "시", "초", "주", "요일", "오전", "오후", "시간",
  // 잦은 담화 표지
  "그냥", "진짜", "근데", "그래서", "그러면", "그럼", "아니", "네", "예", "응",
  "음", "어", "아", "오", "와", "이제", "지금", "좀", "많이", "조금", "다시",
  "너무", "정말", "완전", "약간", "잘", "더", "덜", "또", "역시", "혹시",
  "일단", "무조건", "대부분", "머시기", "뭐시기", "모시", "그리고", "하지만", "그런데", "그러니까", "왜냐면", "때문",
  // 대화 잡음
  "말", "생각", "사람", "일", "때문", "이야기", "얘기", "느낌", "정신",
  // 카카오톡 산출물
  "사진", "동영상", "이모티콘", "음성메시지", "파일", "삭제", "메시지",
  "카카오톡", "카톡", "대화", "채팅", "채팅방", "톡", "님",
  // 영문 기능어 — 영어로 내보낸 대화에서 상위권을 그대로 채운다.
  // (대소문자는 집계 단계에서 이미 합쳐진 뒤라 소문자만 적으면 된다.)
  "the", "a", "an", "and", "or", "but", "of", "to", "in", "on", "at", "for",
  "with", "from", "by", "as", "is", "am", "are", "was", "were", "be", "been",
  "do", "does", "did", "have", "has", "had", "can", "will", "would", "should",
  "it", "this", "that", "these", "those", "there", "here", "what", "who",
  "you", "me", "my", "your", "we", "us", "our", "he", "she", "his", "her",
  "they", "them", "their", "i", "im", "its",
  // 감탄사·추임새 — 한국어 쪽 '그냥·진짜·근데'와 같은 자리
  "oh", "omg", "aha", "ah", "eh", "um", "uh", "hmm", "hm", "haha", "hehe", "hoho", "wow",
  "yeah", "yea", "yep", "yup", "nope", "nah", "ok", "okay", "lol", "yes", "no",
  "hi", "hello", "hey", "bye", "thanks", "thank", "please", "sorry", "well",
  "just", "really", "very", "too", "also", "now", "then", "still", "maybe",
]);

/**
 * One-syllable nouns worth keeping. Everything else of length 1 is dropped,
 * because single-syllable output is overwhelmingly mis-segmentation. A word that
 * is also a counter or a suffix (개, 말, 차, 등) stays a stopword.
 */
export const KEEP_SINGLE: ReadonlySet<string> = new Set([
  "밥", "술", "집", "돈", "책", "옷", "물", "잠", "폰", "약", "꿈", "땅",
  "산", "강", "비", "눈", "불", "빵", "국", "떡", "피", "살", "키", "값",
  "글", "곡", "춤", "쌀", "닭", "소", "몸", "손", "발",
  "입", "코", "귀", "머리", "배", "팔", "다리",
]);

/**
 * Nouns whose last syllable is spelled like a particle. Without this the
 * fallback turns 고양이 into 고양 and 결과 into 결.
 *
 * The list is deliberately short: this path only runs when the WASM analyser
 * failed to load, and no suffix rule can ever be right about Korean — which is
 * exactly why the morphological analyser is the primary implementation.
 */
export const PROTECTED_NOUNS: ReadonlySet<string> = new Set([
  // …이
  "고양이", "아이", "어린이", "종이", "오이", "나이", "사이", "차이", "놀이",
  "길이", "높이", "깊이", "넓이", "먹이", "손잡이", "목걸이", "귀걸이", "달이",
  "매미", "허이",
  // …가
  "국가", "물가", "평가", "증가", "추가", "참가", "작가", "화가", "휴가",
  "대가", "원가", "단가", "결가", "성가", "진가", "저가", "고가",
  // …과
  "결과", "사과", "효과", "성과", "학과", "치과", "내과", "외과", "통과",
  "경과", "과과",
  // …도
  "태도", "온도", "속도", "각도", "제도", "지도", "채도", "밀도", "강도",
  "고도", "위도", "경도", "용도", "빈도", "척도", "정도", "신도", "수도",
  // …로
  "도로", "통로", "진로", "경로", "회로", "미로", "종로", "선로", "항로",
  // …의
  "정의", "주의", "회의", "강의", "문의", "편의", "신의", "예의", "의의",
  // …만
  "불만", "비만", "자만", "태만", "충만",
  // …는 / …은 / …를 / …을 / …에
  "구름", "마음", "처음", "사슴", "느낌표",
]);

/**
 * Particles stripped by the rule-based fallback, longest first so that
 * `에서` wins over `서`. Only used when the WASM analyser fails to load.
 */
export const JOSA_SUFFIXES: readonly string[] = [
  "이라고는", "라고는", "이라는", "라는", "이라고", "라고", "이라며", "라며",
  "에서부터", "으로서는", "으로써는", "에게서는", "한테서는",
  "으로서", "으로써", "에게서", "한테서", "에서는", "에서도", "이라도", "라도",
  "이나마", "나마", "이든지", "든지", "이야말로", "야말로",
  "께서는", "에게는", "한테는", "에게도", "한테도", "으로는", "으로도",
  "밖에", "부터", "까지", "조차", "마저", "처럼", "보다", "같이", "만큼",
  "에게", "한테", "께서", "으로", "이랑", "하고", "이나", "에다", "에서",
  "이며", "이든", "이고", "이면", "이란", "이야",
  "은", "는", "이", "가", "을", "를", "에", "의", "와", "과", "도", "만",
  "로", "랑", "께", "야", "나", "며", "고", "든",
];

/**
 * Endings that new words pick up in chat, on top of the particles above. Used
 * only where the chat itself shows the stem on its own; see `buzz.ts`.
 */
export const WORD_ENDINGS: readonly string[] = [
  ...JOSA_SUFFIXES,
  "이잖아", "잖아", "인데요", "인데", "이네요", "이네", "네요", "네", "이에요", "예요",
  "이다", "이야", "이냐", "이지", "이죠", "이라", "이래", "이었어", "였어", "입니다",
  "임", "인듯", "인가", "인", "이요", "요", "지", "죠", "냐", "다", "함", "하네",
  "하다", "한다", "하는", "하자", "해요", "했다", "했어", "해", "하기", "된다", "됨",
  "는다", "는데", "는", "았다", "었다", "았어", "었어", "아", "어", "음", "자", "고", "들",
].sort((a, b) => b.length - a.length);
