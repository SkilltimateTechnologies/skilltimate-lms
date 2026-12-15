import ExamDownload from "./ExamDownload";

export default function ExamUnavailable({
  title = "Exams",
  studio = false,
  download = false,
}: {
  title?: string;
  studio?: boolean;
  download?: boolean;
}) {
  return (
    <div className="exam-shelf">
      <div className="shelf-title">
        <h1>{title}</h1>
      </div>
      <p className="panel" role="status">
        {title} {title === "Live monitor" ? "is" : "are"} temporarily
        unavailable.{" "}
        {studio
          ? "The exam scheduling database update (0005) is pending. Refresh after it’s applied."
          : "Please try again shortly. If your exam is due to start, contact your instructor."}
      </p>
      {download && <ExamDownload />}
    </div>
  );
}
