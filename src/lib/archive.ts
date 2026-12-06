/** The all-jobs archive: a static, paginated list of every indexable job, so crawlers can reach each one. */
export const ARCHIVE_PATH = "/all-jobs";
export const ARCHIVE_PAGE_SIZE = 100;
/** Page 1 lives at /all-jobs, the rest at /all-jobs/2 and so on. */
export const archivePath = (page: number) => (page <= 1 ? ARCHIVE_PATH : `${ARCHIVE_PATH}/${page}`);
