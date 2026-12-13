import { Download, FileArchive } from "lucide-react";
import type { Project } from "@/services/projects";
import { projectSize, projectURL } from "@/lib/project";
import type { ReactNode } from "react";
export default function ProjectList({
  projects,
  controls,
}: {
  projects: Project[];
  controls?: (project: Project) => ReactNode;
}) {
  if (!projects.length) return null;
  return (
    <div className="project-list">
      {projects.map((project, index) => (
        <article
          key={project.id}
          className={`project-kit tone-${[1, 2, 3, 0][index % 4]}`}
        >
          <div className="project-line">
            <div>
              <h3>{project.title}</h3>
              <p className="project-file">
                <FileArchive size={17} aria-hidden="true" />
                {project.fileName} · {projectSize(project.size)}
              </p>
            </div>
            <div className="project-tools">
              <a
                className="btn small"
                href={projectURL(project.id)}
                download
                aria-label={`Download ${project.title}`}
              >
                <Download size={17} aria-hidden="true" />
                Download ZIP
              </a>
              {controls?.(project)}
            </div>
          </div>
          <details>
            <summary>How to run</summary>
            <p>{project.instructions}</p>
          </details>
        </article>
      ))}
    </div>
  );
}
