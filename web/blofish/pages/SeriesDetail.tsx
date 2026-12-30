// web/blofish/pages/SeriesDetail.tsx
// Libfish: https://playfish.org
// Copyright (c) 2026 Michael Mattsson <michael@playfish.org>. All rights reserved.
//
// The series page: seasons, episodes, files and release search for one series.

import { useState } from "react";
import RenameDialog from "../components/RenameDialog";
import { LibraryPicker } from "./Libraries";
import { useParams } from "react-router";
import { useNavigate } from "../lib/router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import type { Episode, GrabRequest, Release, SeriesDetail } from "@libfish/web/api/types";
import { Icons } from "@libfish/web/components/icons";
import InteractiveSearch from "../components/InteractiveSearch";
import MediaHero from "@libfish/web/components/MediaHero";
import { MediaStatusBadge, QualityTag } from "../components/status";
import { Badge, Button, ConfirmDialog, EmptyState, MonitorButton, Progress, QueryView, Toggle } from "@libfish/web/components/ui";
import { episodeCode, formatBytes, formatDate } from "@libfish/web/lib/format";
import { useApiMutation } from "../lib/mutation";
import { seriesCompletion } from "./SeriesList";

type Season = SeriesDetail["seasons"][number];
type Interactive = { season: number; episode?: Episode } | null;

function EpisodeRow({ s, ep, onInteractive }: { s: SeriesDetail; ep: Episode; onInteractive: () => void }) {
  const monitor = useApiMutation((v: boolean) => api.episodes.setMonitored(ep.id, v), { invalidate: [["series", s.id]] });
  const search = useApiMutation(() => api.episodes.search(ep.id), {
    invalidate: [["queue"], ["series", s.id]],
    success: (r) => (r.grabbed.length ? `Grabbed ${r.grabbed.map((g) => g.title).join(", ")}` : r.message || "Nothing suitable found"),
  });
  return (
    <tr className={ep.monitored ? "" : "dim"}>
      <td className="col-icon">
        <MonitorButton monitored={ep.monitored} disabled={monitor.isPending} onChange={(v) => monitor.mutate(v)} />
      </td>
      <td className="num nowrap muted">{ep.episode}</td>
      <td>
        <div className="ep-title">{ep.title || <span className="muted">TBA</span>}</div>
        {ep.file && (
          <div className="muted small">
            <QualityTag quality={ep.file.quality} /> {formatBytes(ep.file.size)}
          </div>
        )}
      </td>
      <td className="nowrap hide-sm">{formatDate(ep.air_date)}</td>
      <td>
        <MediaStatusBadge status={ep.status} monitored={ep.monitored} />
      </td>
      <td className="col-actions nowrap">
        <button className="icon-btn" title={`Automatic search ${episodeCode(ep.season, ep.episode)}`} disabled={search.isPending} onClick={() => search.mutate()}>
          {search.isPending ? <span className="spinner spinner-sm" /> : Icons.bolt}
        </button>
        <button className="icon-btn" title={`Interactive search ${episodeCode(ep.season, ep.episode)}`} onClick={onInteractive}>
          {Icons.search}
        </button>
      </td>
    </tr>
  );
}

function SeasonSection({
  s,
  season,
  defaultOpen,
  onInteractive,
  setDetail,
}: {
  s: SeriesDetail;
  season: Season;
  defaultOpen: boolean;
  onInteractive: (i: Interactive) => void;
  setDetail: (d: SeriesDetail) => void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const monitor = useApiMutation((v: boolean) => api.series.setSeasonMonitored(s.id, season.season, v), {
    onSuccess: setDetail,
    success: (_d, v) => `Season ${season.season} ${v ? "monitored" : "unmonitored"}`,
  });
  const search = useApiMutation(() => api.series.searchSeason(s.id, season.season), {
    invalidate: [["queue"], ["series", s.id]],
    success: (r) => (r.grabbed.length ? `Grabbed ${r.grabbed.length} release${r.grabbed.length > 1 ? "s" : ""}` : r.message || "Nothing suitable found"),
  });
  const aired = season.episodes.filter((e) => e.status !== "unaired");
  const have = season.episodes.filter((e) => e.file).length;
  const frac = aired.length ? have / aired.length : 0;
  const name = season.season === 0 ? "Specials" : `Season ${season.season}`;
  const episodes = [...season.episodes].sort((a, b) => b.episode - a.episode);

  return (
    <section className={open ? "season open" : "season"}>
      <div className="season-head">
        <MonitorButton monitored={season.monitored} disabled={monitor.isPending} onChange={(v) => monitor.mutate(v)} />
        <button className="season-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          <span className="chev">{Icons.chevron}</span>
          <span className="season-name">{name}</span>
          <span className="season-count">
            <Badge tone={have >= aired.length && aired.length > 0 ? "good" : have === 0 ? (season.monitored ? "bad" : "neutral") : "warn"}>
              {have} / {aired.length}
            </Badge>
          </span>
          <span className="season-progress hide-sm">
            <Progress value={frac} tone={frac >= 1 ? "good" : "accent"} />
          </span>
        </button>
        <div className="row-actions">
          <button className="icon-btn" title={`Search ${name}`} disabled={search.isPending} onClick={() => search.mutate()}>
            {search.isPending ? <span className="spinner spinner-sm" /> : Icons.bolt}
          </button>
          <button className="icon-btn" title={`Interactive search ${name}`} onClick={() => onInteractive({ season: season.season })}>
            {Icons.search}
          </button>
        </div>
      </div>
      {open && (
        <div className="table-wrap flush">
          {episodes.length === 0 ? (
            <p className="muted pad">No episodes listed yet.</p>
          ) : (
            <table className="table episodes">
              <thead>
                <tr>
                  <th className="col-icon" aria-label="Monitored" />
                  <th className="num">#</th>
                  <th>Title</th>
                  <th className="hide-sm">Air date</th>
                  <th>Status</th>
                  <th className="col-actions" aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {episodes.map((ep) => (
                  <EpisodeRow key={ep.id} s={s} ep={ep} onInteractive={() => onInteractive({ season: season.season, episode: ep })} />
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </section>
  );
}

function SeriesView({ s }: { s: SeriesDetail }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const profiles = useQuery({ queryKey: ["profiles"], queryFn: api.profiles.list });
  const [interactive, setInteractive] = useState<Interactive>(null);
  const [deleting, setDeleting] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const setDetail = (d: SeriesDetail) => {
    qc.setQueryData(["series", s.id], d);
    void qc.invalidateQueries({ queryKey: ["series"], exact: true });
  };

  const update = useApiMutation((u: { monitored?: boolean; quality_profile_id?: number }) => api.series.update(s.id, u), {
    invalidate: [["series"]],
    success: (_r, u) => (u.monitored !== undefined ? (u.monitored ? "Monitored" : "Unmonitored") : "Profile updated"),
  });
  const refresh = useApiMutation(() => api.series.refresh(s.id), { onSuccess: setDetail, success: "Episodes refreshed from TMDB" });
  const search = useApiMutation(() => api.series.search(s.id), {
    invalidate: [["queue"], ["series", s.id]],
    success: (r) => (r.grabbed.length ? `Grabbed ${r.grabbed.length} release${r.grabbed.length > 1 ? "s" : ""}` : r.message || "Nothing suitable found"),
  });
  const remove = useApiMutation((files: boolean) => api.series.remove(s.id, files), {
    invalidate: [["series"], ["discover"]],
    success: `Deleted ${s.title}`,
    onSuccess: () => navigate("/tv"),
  });

  const seasons = [...s.seasons].sort((a, b) => (a.season === 0 ? 1 : b.season === 0 ? -1 : b.season - a.season));
  const latestAired = seasons.find((x) => x.season > 0 && x.episodes.some((e) => e.status !== "unaired"))?.season;
  const c = seriesCompletion(s);

  const grabTarget = (r: Release): Omit<GrabRequest, "release"> => {
    const season = s.seasons.find((x) => x.season === (r.season ?? interactive?.season));
    let eps: Episode[] = [];
    if (interactive?.episode && !r.full_season) eps = [interactive.episode];
    else if (season) eps = r.full_season || !r.episodes.length ? season.episodes : season.episodes.filter((e) => r.episodes.includes(e.episode));
    return { series_id: s.id, episode_ids: eps.map((e) => e.id) };
  };

  return (
    <div className="detail">
      <MediaHero
        kind="tv"
        title={s.title}
        year={s.year}
        posterUrl={s.poster_url}
        backdropUrl={s.backdrop_url}
        badges={
          <>
            <Badge tone={s.status === "continuing" ? "info" : "neutral"}>{s.status}</Badge>
            <Badge tone={c.tone}>
              {s.episode_file_count} / {s.episode_count} episodes
            </Badge>
          </>
        }
        facts={
          <>
            <a href={`https://www.themoviedb.org/tv/${s.tmdb_id}`} target="_blank" rel="noreferrer">
              TMDB
            </a>
            <span>{s.seasons.filter((x) => x.season > 0).length} seasons</span>
            <span>Added {formatDate(s.added_at)}</span>
          </>
        }
        actions={
          <>
            <Button variant="primary" icon={Icons.bolt} loading={search.isPending} onClick={() => search.mutate()}>
              Search monitored
            </Button>
            <Button icon={Icons.refresh} loading={refresh.isPending} onClick={() => refresh.mutate()}>
              Refresh
            </Button>
            <Button icon={Icons.edit} onClick={() => setRenaming(true)} title="Rename the folder and files to the naming formats">
              Rename
            </Button>
            <Button variant="ghost" icon={Icons.trash} onClick={() => setDeleting(true)}>
              Delete
            </Button>
          </>
        }
      >
        <p className="overview">{s.overview || <span className="muted">No overview.</span>}</p>
        <section className="panel">
          <div className="kv kv-inline">
            <span>Monitored</span>
            <Toggle checked={s.monitored} disabled={update.isPending} onChange={(v) => update.mutate({ monitored: v })} />
            <span>Quality profile</span>
            <select value={s.quality_profile_id} disabled={update.isPending} onChange={(e) => update.mutate({ quality_profile_id: Number(e.target.value) })}>
              {!profiles.data?.some((p) => p.id === s.quality_profile_id) && <option value={s.quality_profile_id}>#{s.quality_profile_id}</option>}
              {profiles.data?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <span>Library</span>
            <LibraryPicker mediaType="tv" id={s.id} rootFolderId={s.root_folder_id} />
            <span>Path</span>
            <code className="break">{s.path}</code>
          </div>
        </section>
      </MediaHero>

      <div className="seasons">
        {seasons.length === 0 ? (
          <EmptyState title="No seasons yet" hint="Try Refresh to fetch episodes from TMDB." />
        ) : (
          seasons.map((season) => (
            <SeasonSection
              key={season.season}
              s={s}
              season={season}
              defaultOpen={season.season === latestAired}
              onInteractive={setInteractive}
              setDetail={setDetail}
            />
          ))
        )}
      </div>

      {interactive && (
        <InteractiveSearch
          title={`${s.title} ${interactive.episode ? episodeCode(interactive.season, interactive.episode.episode) : `Season ${interactive.season}`}`}
          queryKey={["series", s.id, interactive.season, interactive.episode?.episode ?? "all"]}
          load={() => api.series.releases(s.id, interactive.season, interactive.episode?.episode)}
          target={grabTarget}
          onClose={() => setInteractive(null)}
        />
      )}
      {renaming && <RenameDialog mediaType="tv" id={s.id} onClose={() => setRenaming(false)} />}
      {deleting && (
        <ConfirmDialog
          title={`Delete ${s.title}?`}
          message="The series and its episodes are removed from Blofish's library."
          options={[{ key: "files", label: "Also delete the series folder from disk", hint: s.path }]}
          loading={remove.isPending}
          onConfirm={(o) => remove.mutate(o.files ?? false)}
          onClose={() => setDeleting(false)}
        />
      )}
    </div>
  );
}

export default function SeriesDetailPage() {
  const id = Number(useParams().id);
  const q = useQuery({ queryKey: ["series", id], queryFn: () => api.series.get(id), enabled: Number.isFinite(id) });
  if (!Number.isFinite(id)) return <EmptyState title="Unknown series" />;
  return <QueryView query={q}>{(s) => <SeriesView s={s} />}</QueryView>;
}
