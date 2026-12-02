/**
 * The FtPB testmotor, which is where the main form and subform example data comes from.
 *
 * It serves the copy the DIBK test team maintains out of an Azure file share, and it does one thing on the way out that a file committed in a repository cannot: it stamps the date fields a form cares about with a date some days ahead, on every request. A ferdigattest example is only valid while its `bekreftelseInnen` and `utfoertInnen` fall inside the next fortnight, and several other form types have a rule of that shape. A committed copy is therefore right on the day it is committed and stale a couple of weeks later, which is the whole reason these examples are read from here rather than kept on disk.
 *
 * Four endpoints are used, all open, none carrying a token:
 *
 *     GET {baseUrl}/api/altinn-app                                the apps it holds data for, and each one's main form data type
 *     GET {baseUrl}/api/xml/{org}/{appName}[?lang=nn]             that app's example files, contents and all, as `{ lang, isFallback, files }`
 *     GET {baseUrl}/api/attachment/{org}/{appName}                that app's attachment types, each with the names of its predefined files
 *     GET {baseUrl}/api/attachment/{org}/{appName}/{dataType}     one predefined file, named by a `fileName` request header, answered as the file itself
 *
 * An app is identified the way Altinn identifies it, `{org}/{appName}`, since the same app name can be held under more than one org (`dibk/et-v4` and `hb/et-v4`).
 *
 * Subforms are attachments as far as the testmotor is concerned, filed under the subform's data type. The download endpoint needs the `fileName` header: without it the testmotor answers 500 with a misleading complaint about a missing folder, and with a name it does not hold it answers 404 naming the data type rather than the file.
 */

/** An app the testmotor holds example data for. */
export interface TestmotorApp {
    /** The app the example data belongs to, as Altinn names it: `{org}/{appName}`, e.g. "dibk/fa-v5". This is what the other methods take. */
    appId: string;
    /** The org part of `appId`, e.g. "dibk". */
    org: string;
    /** The app name part of `appId`, e.g. "fa-v5". Not unique on its own: "dibk/et-v4" and "hb/et-v4" are different apps. */
    appName: string;
    /**
     * Altinn data type id of the app's main form, e.g. "FA".
     *
     * Not unique. `fa-v3` and `fa-v5` are both filed under `FA` and hold different data, so the app id is the key that identifies example data and the data type alone is not.
     */
    mainFormId: string;
    /** Whether the testmotor keeps Nynorsk example files for this app's main form, which `fetchFormXml` answers when asked for `lang: "nn"`. Its subforms have Bokmål files only. */
    supportsNynorsk: boolean;
}

/** The languages the testmotor keeps example files in: Bokmål and Nynorsk. */
export type TestmotorLang = "nb" | "nn";

/** How `fetchFormXml` is asked. */
export interface TestmotorFormXmlOptions {
    /**
     * Which language's files to answer. Without it the testmotor answers the Bokmål ones, as it always has.
     *
     * With it, only files in that language are answered. The testmotor answers Bokmål for an app with no files in the language asked for, and those are left out rather than passed on as something they are not.
     */
    lang?: TestmotorLang;
}

/** One example file as the testmotor answers it. */
export interface TestmotorXmlFile {
    /**
     * The file's bare stem, without the extension.
     *
     * For a main form both the ordering prefix and the extension are stripped by the testmotor, so `01_Maksimumsversjon.xml` on the share arrives as `Maksimumsversjon`. For a subform the testmotor answers the whole file name and this client strips the `.xml`, so the two read alike.
     */
    name: string;
    /** The XML itself. A main form's date fields are freshly stamped. A subform's are not, as far as has been seen. */
    contents: string;
}

/** What a transport has to answer with. Deliberately close to `Response`, minus the parts nothing here reads. */
export interface TestmotorHttpResponse {
    ok: boolean;
    status: number;
    statusText: string;
    /** The parsed JSON body, or whatever stood in for it when the answer was not JSON. */
    body: unknown;
}

/** What a request needs beyond its URL. Absent for the JSON endpoints, which need nothing more. */
export interface TestmotorRequest {
    /** Headers to send. The subform download names its file this way. */
    headers?: Record<string, string>;
    /** How to read the body. "json", the default, parses it. "text" answers it as it came, which is what a file download needs. */
    accept?: "json" | "text";
}

/**
 * How a request is actually made.
 *
 * This exists so a caller can keep its own timeouts, logging and error envelope rather than having a second HTTP stack arrive with this package. It is handed a whole URL and, for some requests, headers and how to read the answer, and it answers a response. Whether that came from `fetch`, from a wrapper around it, or from a fixture is nothing this module needs to know. Throwing is allowed and expected for a request that never reached the host at all.
 *
 * A transport that ignores the second argument still serves the main form endpoints, but every subform download will fail, because the testmotor cannot tell which file is wanted without the header.
 */
export type TestmotorFetch = (url: string, request?: TestmotorRequest) => Promise<TestmotorHttpResponse>;

export interface TestmotorClientOptions {
    /**
     * Where the testmotor lives. Empty switches it off.
     *
     * May be a function, which is read on every request rather than once. A caller that takes this from the environment wants `dotenv` to have run first, and its tests want to move the host between cases.
     */
    baseUrl: string | (() => string);
    /** How a request is made. Defaults to one built on the global `fetch`. */
    fetch?: TestmotorFetch;
    /** How long an answer is reused. Zero disables reuse, though concurrent callers still share one request. */
    cacheTtlMs?: number;
    /**
     * How long the built-in transport waits for one request, reading the body included, before giving up. Zero waits as long as `fetch` does, which is undici's five minutes.
     *
     * Only the built-in transport reads this. A caller that supplies `fetch` keeps its own timeout, which is part of why it would supply one.
     */
    timeoutMs?: number;
    /**
     * The largest body, in bytes, the built-in transport reads before giving up. Zero reads whatever arrives.
     *
     * Only the built-in transport reads this, as for `timeoutMs`.
     */
    maxBodyBytes?: number;
}

export interface TestmotorClient {
    /** Whether a base URL is configured at all. False means the testmotor is switched off. */
    readonly configured: boolean;
    /** The apps the testmotor holds example data for, in the order it answers them. */
    fetchApps(): Promise<TestmotorApp[]>;
    /**
     * One app's example form files, in the order the testmotor answers them. Empty when it holds none.
     *
     * `appId` is `{org}/{appName}`, as `fetchApps` answers it. Anything else is refused without a request, as is a `lang` other than "nb" or "nn".
     */
    fetchFormXml(appId: string, options?: TestmotorFormXmlOptions): Promise<TestmotorXmlFile[]>;
    /**
     * One subform's predefined example files as one app holds them, in the order the testmotor lists them. Empty when the app holds none for that data type.
     *
     * The app matters, not only the data type: the same subform can hold different files under different apps. Files with identical contents under different names are all answered, as the testmotor lists them.
     *
     * `appId` is `{org}/{appName}`, as for `fetchFormXml`.
     */
    fetchSubformXml(appId: string, dataType: string): Promise<TestmotorXmlFile[]>;
    /** Forgets everything read so far. Only tests need this. */
    clearCache(): void;
}

/**
 * How long an answer is reused by default.
 *
 * Five minutes is how long the testmotor caches its own reads of the Azure share, so asking more often than this mostly re-reads that cache, and the dates it stamps only move from one day to the next.
 */
export const DEFAULT_CACHE_TTL_MS = 5 * 60_000;

/**
 * How long the built-in transport waits for a request by default.
 *
 * Without a limit a testmotor that accepts the connection and never answers holds every caller of that request for minutes, since a request in flight is shared. Thirty seconds is the limit the two consumers use for their other upstreams.
 */
export const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * The largest body the built-in transport reads by default: 20 MB.
 *
 * The timeout alone does not bound a body. A testmotor that answers quickly can send hundreds of megabytes inside thirty seconds, and all of it would be held in memory. An app's example files, contents and all, come to well under a megabyte, so this leaves a wide margin.
 */
export const DEFAULT_MAX_BODY_BYTES = 20 * 1024 * 1024;

/** Thrown by `readBody` when a body passes the limit, so the transport can say so rather than call it unreadable. */
class BodyTooLargeError extends Error {}

/**
 * Reads a response body as text, giving up as soon as it passes `maxBytes`.
 *
 * A declared `Content-Length` over the limit is refused before anything is read. Otherwise the body is read as it arrives and abandoned at the first chunk that takes it over, so an answer that never declared its length cannot fill memory either.
 *
 * A stand-in for `Response` that has only `text()`, as a caller's tests may put in place of the global `fetch`, is read with that: it has no headers to check and no stream to count.
 *
 * @param response - The response to read.
 * @param maxBytes - The limit. Zero or less reads the whole body.
 */
async function readBody(response: Response, maxBytes: number): Promise<string> {
    if (maxBytes <= 0) {
        return response.text();
    }
    // Optional, for the stand-ins described above: typed as a Response, but not always one.
    if (Number(response.headers?.get("content-length")) > maxBytes) {
        await response.body?.cancel();
        throw new BodyTooLargeError();
    }
    if (typeof response.body?.getReader !== "function") {
        return response.text();
    }
    const reader = response.body.getReader();
    // Decoded as it arrives, with `stream` holding back a character split across two chunks until the rest of it comes.
    const decoder = new TextDecoder();
    let text = "";
    let size = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) {
            break;
        }
        size += value.byteLength;
        if (size > maxBytes) {
            await reader.cancel();
            throw new BodyTooLargeError();
        }
        text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
}

interface CacheEntry {
    at: number;
    value: Promise<unknown>;
    settled: boolean;
}

/**
 * A transport built on the global `fetch`, used when a caller supplies none.
 *
 * Every failure names the URL that failed. Callers surface these messages to people who need "could not be reached" to read differently from "holds nothing for this app", and a bare `fetch failed` does not say which host was unreachable. A timeout says so in as many words, since the abort itself reads only "The operation was aborted due to timeout".
 *
 * @param timeoutMs - How long one request may take, body included. Zero for no limit of its own.
 * @param maxBodyBytes - The largest body read before giving up. Zero for no limit.
 */
function createDefaultFetch(timeoutMs: number, maxBodyBytes: number): TestmotorFetch {
    const failure = (url: string, error: unknown, what: string) =>
        error instanceof Error && error.name === "TimeoutError"
            ? new Error(`${url} did not answer within ${timeoutMs} ms`, { cause: error })
            : new Error(`${url} ${what}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });

    return async (url, request) => {
        const signal = timeoutMs > 0 ? AbortSignal.timeout(timeoutMs) : undefined;
        let response: Response;
        let text: string;
        try {
            response = await fetch(url, { headers: request?.headers, signal });
        } catch (error) {
            throw failure(url, error, "could not be reached");
        }
        try {
            text = await readBody(response, maxBodyBytes);
        } catch (error) {
            if (error instanceof BodyTooLargeError) {
                throw new Error(`${url} answered more than ${maxBodyBytes} bytes, so the answer was not read`, { cause: error });
            }
            throw failure(url, error, "could not be read");
        }

        if (!response.ok) {
            // Carried through as text, because an error page is worth quoting and is rarely JSON.
            return { ok: false, status: response.status, statusText: response.statusText, body: text };
        }

        if (request?.accept === "text") {
            return { ok: true, status: response.status, statusText: response.statusText, body: text };
        }

        try {
            return { ok: true, status: response.status, statusText: response.statusText, body: JSON.parse(text) };
        } catch (error) {
            throw new Error(`${url} did not answer JSON: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
        }
    };
}

/**
 * How many of one subform's files are downloaded at the same time.
 *
 * Each file is a request of its own, and a list of a few hundred would otherwise go out as one burst. Four keeps a handful of files quick without sending them all at once.
 */
const SUBFORM_DOWNLOAD_CONCURRENCY = 4;

/**
 * The most files one subform may list before the list is refused rather than downloaded.
 *
 * The whole testmotor held 535 files when this was written, across every app and data type, and one subform holds a handful. A list far past that is a fault in the testmotor, and downloading it would be hundreds of requests for nothing.
 */
const MAX_SUBFORM_FILES = 100;

/**
 * Runs `task` for every item, no more than `limit` at a time, answering the results in the items' order.
 *
 * Fails as soon as one task fails, as `Promise.all` does.
 */
async function mapWithConcurrency<T, R>(items: T[], limit: number, task: (item: T) => Promise<R>): Promise<R[]> {
    const results: R[] = new Array(items.length);
    let next = 0;
    const worker = async () => {
        while (next < items.length) {
            const index = next;
            next += 1;
            results[index] = await task(items[index]!);
        }
    };
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
    return results;
}

/**
 * One string field of an entry, or null when there is nothing usable there.
 *
 * The entry is whatever was in the list, which is not necessarily an object: a list from the testmotor can carry a null, and has. Reaching into one of those for a field is the difference between dropping an unusable entry and failing the whole request.
 */
function stringField(entry: unknown, name: string): string | null {
    if (typeof entry !== "object" || entry === null) {
        return null;
    }
    const value = (entry as Record<string, unknown>)[name];
    return typeof value === "string" && value !== "" ? value : null;
}

/**
 * An app id split into its org and app name, or null when it is not of the form `{org}/{appName}`.
 *
 * Both parts must be there, and neither may be `.` or `..`. Each part is encoded on its own when it goes into a path, which keeps any other character from changing the path, but a dot segment is left alone by encoding and would still be resolved by the host.
 */
function splitAppId(appId: string): { org: string; appName: string } | null {
    const parts = appId.split("/");
    if (parts.length !== 2 || parts.some((part) => part === "" || part === "." || part === "..")) {
        return null;
    }
    return { org: parts[0]!, appName: parts[1]! };
}

/** The path segment `{org}/{appName}` for an app id, each part encoded, or null when the id is not of that form. */
function appIdPath(appId: string): string | null {
    const parts = splitAppId(appId);
    return parts ? `${encodeURIComponent(parts.org)}/${encodeURIComponent(parts.appName)}` : null;
}

/** The refusal for an app id that is not of the form `{org}/{appName}`. Nothing is asked for: the testmotor would answer a 404 or another app's data. */
function notAnAppId(appId: string): Promise<never> {
    return Promise.reject(
        new Error(`"${appId}" is not an app id of the form {org}/{appName}, e.g. "dibk/fa-v5", so the testmotor was not asked for it.`)
    );
}

/** A short, quotable rendering of whatever came back with a failed request. */
function describeBody(body: unknown): string {
    if (body === undefined || body === null || body === "") {
        return "";
    }
    const text = typeof body === "string" ? body : JSON.stringify(body);
    return `: ${text.slice(0, 200)}`;
}

/**
 * A client for one testmotor.
 *
 * @param options - Where it lives, how to reach it, and how long to reuse an answer.
 * @returns The client. Nothing is requested until something is asked for.
 */
export function createTestmotorClient(options: TestmotorClientOptions): TestmotorClient {
    const { baseUrl, cacheTtlMs = DEFAULT_CACHE_TTL_MS, timeoutMs = DEFAULT_TIMEOUT_MS, maxBodyBytes = DEFAULT_MAX_BODY_BYTES } = options;
    const transport = options.fetch ?? createDefaultFetch(timeoutMs, maxBodyBytes);
    const cache = new Map<string, CacheEntry>();

    /**
     * The base URL as it stands, with any trailing slash removed so paths append cleanly.
     *
     * The slashes are counted off one by one, since a pattern such as `/\/+$/` takes time that grows with the square of a long run of slashes.
     */
    function currentBaseUrl(): string {
        const trimmed = ((typeof baseUrl === "function" ? baseUrl() : baseUrl) ?? "").trim();
        let end = trimmed.length;
        while (end > 0 && trimmed[end - 1] === "/") {
            end -= 1;
        }
        return trimmed.slice(0, end);
    }

    /**
     * Makes one request, reusing a recent answer.
     *
     * The promise is cached rather than the value, so a page load asking for the same app several times makes one request instead of racing several. A rejection is evicted immediately, because caching a failure would let a moment of the host being down outlast the outage.
     *
     * Sharing and reuse are separate questions. A request still in flight is always shared, whatever the time to live says, so callers cannot fan out to the same endpoint at once. Only once it has settled does freshness decide, which for a time to live of zero is never.
     *
     * Answers are keyed by the host as well as the request, because the base URL can be a function and change between calls. Without it, moving the host would go on serving the old host's answers until they expired. The host is read before the cache for the same reason, so a client with no base URL refuses even when it holds an answer.
     *
     * The request part of the key is not always the path. Every predefined file of a subform shares one URL and is told apart by a header, so those requests are keyed by the file name as well.
     */
    function cached<T>(key: string, path: string, request: TestmotorRequest | undefined, read: (url: string, body: unknown) => T): Promise<T> {
        const host = currentBaseUrl();
        if (!host) {
            return Promise.reject(new Error("The testmotor has no base URL configured, so it cannot be asked for anything."));
        }

        const cacheKey = `${host}${key}`;
        const hit = cache.get(cacheKey);
        if (hit && (!hit.settled || Date.now() - hit.at < cacheTtlMs)) {
            return hit.value as Promise<T>;
        }

        const url = `${host}${path}`;
        const value = (async () => {
            const response = await transport(url, request);
            if (!response.ok) {
                // The testmotor's own 404 names the data type and not the file, so the file is named here.
                const file = request?.headers?.fileName ? ` (file ${request.headers.fileName})` : "";
                throw new Error(`${url}${file} answered ${response.status} ${response.statusText}${describeBody(response.body)}`);
            }
            return read(url, response.body);
        })();

        const entry: CacheEntry = { at: Date.now(), value, settled: false };
        cache.set(cacheKey, entry);
        value.then(
            () => {
                entry.settled = true;
            },
            () => {
                // Evicting is enough to make it unreachable, so a rejected entry never needs marking as settled.
                if (cache.get(cacheKey)?.value === value) {
                    cache.delete(cacheKey);
                }
            }
        );
        return value;
    }

    /** One JSON endpoint that answers a list. */
    function getList(path: string): Promise<unknown[]> {
        return cached(path, path, undefined, (url, body) => {
            if (!Array.isArray(body)) {
                throw new Error(`${url} did not answer a list.`);
            }
            return body;
        });
    }

    /**
     * The files one app's example endpoint answers, in the language asked for.
     *
     * The testmotor answers them wrapped, as `{ lang, isFallback, files }`, since it can serve a form's examples in Bokmål or Nynorsk. Without a `lang` nothing is sent, and the files are the Bokmål ones whatever the answer says. With one, the files are kept only when the answer says they are in that language. That is read off `lang` rather than `isFallback`, because for an app without Nynorsk the testmotor answers Bokmål with `isFallback` false.
     */
    function getXmlFiles(path: string, lang: TestmotorLang | undefined): Promise<unknown[]> {
        const query = lang === undefined ? path : `${path}?lang=${lang}`;
        return cached(query, query, undefined, (url, body) => {
            const answer = typeof body === "object" && body !== null ? (body as { files?: unknown; lang?: unknown }) : undefined;
            if (!Array.isArray(answer?.files)) {
                throw new Error(`${url} did not answer an object with a list of files.`);
            }
            return lang === undefined || answer.lang === lang ? answer.files : [];
        });
    }

    /** One predefined file, named by the header the testmotor tells its files apart by. */
    function getFile(path: string, fileName: string): Promise<string> {
        // A header value is bytes, and fetch refuses a character above U+00FF before anything is sent, with an error that reads like the host was unreachable. No file on the testmotor has such a name today (checked 2026-10-06, all 535 are ASCII), so this only makes the failure say what it is.
        if ([...fileName].some((character) => character.codePointAt(0)! > 0xff)) {
            return Promise.reject(
                new Error(
                    `${path} (file ${fileName}) cannot be downloaded: the testmotor is asked for a file by a fileName header, and a header cannot carry this name.`
                )
            );
        }
        return cached(`${path}\n${fileName}`, path, { headers: { fileName }, accept: "text" }, (url, body) => {
            if (typeof body !== "string") {
                throw new Error(`${url} (file ${fileName}) did not answer the file as text.`);
            }
            return body;
        });
    }

    return {
        get configured() {
            return currentBaseUrl() !== "";
        },

        async fetchApps() {
            const body = await getList("/api/altinn-app");
            // An entry missing either field cannot be used as a key or filed under a data type, so it is dropped rather than passed on as a half-identified app.
            const apps: TestmotorApp[] = [];
            for (const entry of body) {
                const appId = stringField(entry, "appId");
                const mainFormId = stringField(entry, "mainFormId");
                // The org and the app name are read off the id rather than off their own fields, so the three cannot disagree, and an id the other methods would refuse is not offered.
                const parts = appId === null ? null : splitAppId(appId);
                if (appId !== null && parts !== null && mainFormId !== null) {
                    apps.push({ appId, ...parts, mainFormId, supportsNynorsk: (entry as { supportsNynorsk?: unknown }).supportsNynorsk === true });
                }
            }
            return apps;
        },

        async fetchFormXml(appId: string, options: TestmotorFormXmlOptions = {}) {
            // Deliberately not sorted. The share orders the files by a numeric prefix that has already been stripped by the time they arrive, so sorting the stems would put "Maksimumsversjon" ahead of "Minimumsversjon" by accident rather than by intent. The order they arrive in is the share's own, and the same order the testmotor's own interface offers.
            const path = appIdPath(appId);
            if (path === null) {
                return notAnAppId(appId);
            }
            const { lang } = options;
            if (lang !== undefined && lang !== "nb" && lang !== "nn") {
                throw new Error(
                    `"${String(lang)}" is not a language the testmotor keeps example files in, which are "nb" and "nn", so the testmotor was not asked.`
                );
            }
            const body = await getXmlFiles(`/api/xml/${path}`, lang);
            // A file with no name cannot be labelled or selected, and one with no contents has nothing to convert, so neither is worth carrying further.
            const files: TestmotorXmlFile[] = [];
            for (const entry of body) {
                const name = stringField(entry, "name");
                const contents = stringField(entry, "contents");
                if (name !== null && contents !== null) {
                    files.push({ name, contents });
                }
            }
            return files;
        },

        async fetchSubformXml(appId: string, dataType: string) {
            const path = appIdPath(appId);
            if (path === null) {
                return notAnAppId(appId);
            }
            const appPath = `/api/attachment/${path}`;
            const types = await getList(appPath);
            const type = types.find((entry) => stringField(entry, "id") === dataType);
            const predefined = (type as { predefined?: unknown } | undefined)?.predefined;
            // Only the XML files. The same list carries PDFs and drawings for the attachment types that are not subforms, and a subform type could in principle hold one too.
            const fileNames = (Array.isArray(predefined) ? predefined : [])
                .map((entry) => stringField(entry, "fileName"))
                .filter((fileName): fileName is string => fileName !== null && /\.xml$/i.test(fileName));

            const filePath = `${appPath}/${encodeURIComponent(dataType)}`;
            if (fileNames.length > MAX_SUBFORM_FILES) {
                throw new Error(
                    `${filePath} lists ${fileNames.length} files, more than the ${MAX_SUBFORM_FILES} a subform is read with, so none were downloaded.`
                );
            }
            const contents = await mapWithConcurrency(fileNames, SUBFORM_DOWNLOAD_CONCURRENCY, (fileName) => getFile(filePath, fileName));
            // A file with nothing in it has nothing to convert, as for the main forms. Any download that failed has already failed the whole call, naming its file.
            const files: TestmotorXmlFile[] = [];
            fileNames.forEach((fileName, index) => {
                if (contents[index]) {
                    files.push({ name: fileName.replace(/\.xml$/i, ""), contents: contents[index] });
                }
            });
            return files;
        },

        clearCache() {
            cache.clear();
        }
    };
}
