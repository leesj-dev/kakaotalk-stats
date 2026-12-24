import { describe, expect, it } from "vitest";
import { buildReport, fileType, itemCount } from "../src/analysis";
import { buildCorpus, parseWithFormat } from "../src/parser";

const report = (csv: string) =>
  buildReport(buildCorpus([parseWithFormat(`Date,User,Message\n${csv}`, "csv")], { roomId: "r", roomName: "방" }));

describe("media", () => {
  it("counts pictures, not the messages that carried them", () => {
    const { media } = report(`2026-01-01 10:00:00,"가온","Photo"
2026-01-01 10:01:00,"가온","3 photos"
2026-01-02 10:00:00,"나린","사진 2장"
2026-01-02 10:01:00,"나린","2 videos"
`);
    expect(media.total.photo).toBe(3);
    expect(media.items).toEqual({ photo: 6, video: 2 });
    expect([...media.photoItems]).toEqual([4, 2]);
    expect(media.photoDay?.count).toBe(4);
    expect(itemCount("사진")).toBe(1);
  });

  it("sorts files by what they are", () => {
    expect(fileType("파일: 회의록.v2.HWPX")).toBe("한글");
    expect(fileType("파일: report.pdf (2.1MB)")).toBe("PDF");
    expect(fileType("File: README")).toBe("기타");
  });

  it("counts deletions by month, though they name no author or time", () => {
    const { media } = report(`2026-01-31 10:00:00,"가온","안녕"
,"","The message has been deleted."
2026-03-01 10:00:00,"나린","응"
,"","The message has been deleted."
,"","The message has been deleted."
`);
    expect(media.total.deleted).toBe(3);
    expect(media.deletedByMonth.map((d) => d.count)).toEqual([1, 2]);
  });

  it("leaves out messages the manager hid", () => {
    const { media } = report(`2026-01-01 10:00:00,"가온","삭제된 메시지입니다."
2026-01-01 10:01:00,"나린","가려진 메시지입니다."
`);
    expect(media.total.deleted).toBe(1);
  });
});
