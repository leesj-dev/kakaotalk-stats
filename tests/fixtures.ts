/**
 * Hand-written exports covering the shapes that broke v1.
 *
 * Every fixture contains, deliberately:
 *   - a message with ", " in it      (v1: `split(", ", 2)` truncated it)
 *   - a message with " : " in it     (v1: `split(" : ")` truncated it)
 *   - a multi-line message
 *   - a member-event system line     (v1: threw on Android/iOS, counted as speech on CSV)
 *   - media placeholders            (v1: exact-token match missed "사진 3장")
 *   - a message crossing midnight    (v1: negative reply gap clamped to 0)
 */

export const ANDROID = `테스트방 님과 카카오톡 대화
저장한 날짜 : 2024-03-04 09:12:00

--------------- 2024년 3월 4일 월요일 ---------------
2024년 3월 4일 오전 9시, 잘못된 줄
2024년 3월 4일 오전 9:05, 가온 : 안녕, 오늘 뭐해?
2024년 3월 4일 오전 9:07, 나린 : 시간 : 세시쯤 어때
2024년 3월 4일 오전 9:08, 가온 : 좋아
두 번째 줄이야
세 번째 줄
2024년 3월 4일 오전 9:10, 나린님이 다솜님을 초대했습니다.
2024년 3월 4일 오전 9:11, 다솜 : 사진
2024년 3월 4일 오전 9:12, 다솜 : 사진 3장
2024년 3월 4일 오전 9:13, 다솜 : 사진 어때여
2024년 3월 4일 오후 11:58, 가온 : 자러간다
--------------- 2024년 3월 5일 화요일 ---------------
2024년 3월 5일 오전 12:03, 나린 : 잘자
2024년 3월 5일 오후 12:00, 가온 : 정오다
`;

export const IOS = `테스트방 님과 카카오톡 대화
저장한 날짜 : 2024. 3. 4. 오전 9:12

2024. 3. 4. 오전 9:05, 가온 : 안녕, 오늘 뭐해?
2024. 3. 4. 오전 9:07, 나린 : 시간 : 세시쯤 어때
2024. 3. 4. 오전 9:08, 가온 : 좋아
두 번째 줄이야
2024. 3. 4. 오전 9:10, 나린님이 다솜님을 초대했습니다.
2024. 3. 4. 오전 9:11, 다솜 : 이모티콘
2024. 3. 4. 오전 9:12, 다솜 : 사진 3장
2024. 3. 4. 오후 11:58, 가온 : 자러간다
2024. 3. 5. 오전 12:03, 나린 : 잘자
2024. 3. 5. 오후 12:00, 가온 : 정오다
`;

export const PC_TXT = `테스트방 님과 카카오톡 대화
저장한 날짜 : 2024-03-04 09:12:00

--------------- 2024년 3월 4일 월요일 ---------------
[가온] [오전 9:05] 안녕, 오늘 뭐해?
[나린] [오전 9:07] 시간 : 세시쯤 어때
[가온] [오전 9:08] 좋아
두 번째 줄이야
나린님이 다솜님을 초대했습니다.
[다솜] [오전 9:11] 삭제된 메시지입니다.
[다솜] [오전 9:12] 사진 3장
[가온] [오후 11:58] 자러간다
--------------- 2024년 3월 5일 화요일 ---------------
[나린] [오전 12:03] 잘자
[가온] [오후 12:00] 정오다
`;

export const CSV = `Date,User,Message
2024-03-04 09:05:12,"가온","안녕, 오늘 뭐해?
2024-03-04 09:07:30,"나린","시간 : 세시쯤 어때
2024-03-04 09:08:01,"가온","좋아
두 번째 줄이야
2024-03-04 09:10:00,"나린","나린님이 다솜님을 초대했습니다."
2024-03-04 09:11:00,"다솜","사진
2024-03-04 09:12:00,"다솜","사진 3장
2024-03-04 23:58:00,"가온","자러간다
2024-03-05 00:03:00,"나린","잘자
2024-03-05 12:00:00,"가온","정오다
`;

/**
 * English iOS export.
 *
 * `NN` is U+202F, the NARROW NO-BREAK SPACE Apple's date formatter puts before
 * AM/PM. It is written as an escape on purpose: as a literal character it is
 * invisible in a diff and survives neither copy-paste nor most editors, and the
 * entire format hinges on matching it.
 */
const NN = "\u202F";

export const IOS_EN = [
  "Talk_2026.8.2 15:25-1.txt",
  `Date Saved : Aug 2, 2026 at 6:37${NN}PM`,
  "",
  "",
  "Tuesday, August 2, 2022",
  `Aug 2, 2022 at 10:49${NN}PM: 안진형  invited 윤현승  and 이승준 .`,
  `Aug 2, 2022 at 10:49${NN}PM, 안진형 : Hello`,
  `Aug 2, 2022 at 10:50${NN}PM, 윤현승 : Photo`,
  `Aug 2, 2022 at 10:51${NN}PM, 윤현승 : Emoticons `,
  `Aug 2, 2022 at 10:52${NN}PM, 안진형 : Yes!`,
  // A deleted message keeps no header at all in this format.
  "The message has been deleted.",
  `Aug 2, 2022 at 10:53${NN}PM, 이승준 : try:`,
  "    do_something()",
  "except:",
  "    pass",
  "Wednesday, August 3, 2022",
  `Aug 3, 2022 at 12:04${NN}AM, 윤현승 : 자정`,
  `Aug 3, 2022 at 12:30${NN}PM, 이승준 : 정오`,
  `Aug 3, 2022 at 1:00${NN}PM, 안진형 : File: report.pdf`,
  `Aug 3, 2022 at 1:01${NN}PM, 안진형 : Video`,
  "",
].join("\r\n");
