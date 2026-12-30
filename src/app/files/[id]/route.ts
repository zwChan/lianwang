import { withContext } from "@/lib/db";
import { getChapter } from "@/lib/tenant";
import { getObject, smallKey } from "@/lib/storage";

/**
 * Serves an uploaded image by its unguessable id. A picture on a shared post is shown
 * on other chapters' sites too, so the lookup goes through the asset_location doorway.
 * `?small` asks for the small copy made at upload; a picture without one is served whole.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const chapter = await getChapter();
  const id = (await params).id.replace(/\.[a-z]+$/, "");
  if (!chapter || !/^[0-9a-f-]{36}$/i.test(id)) return new Response("not found", { status: 404 });
  const [asset] = await withContext({ chapterId: chapter.id }, (tx) =>
    tx<{ storage_key: string; content_type: string }[]>`select storage_key, content_type from asset_location(${id})`,
  );
  if (!asset) return new Response("not found", { status: 404 });
  const small = new URL(req.url).searchParams.has("small") ? await getObject(smallKey(asset.storage_key)) : null;
  const body = small ?? (await getObject(asset.storage_key));
  if (!body) return new Response("not found", { status: 404 });
  return new Response(Buffer.from(body), {
    headers: { "Content-Type": small ? "image/jpeg" : asset.content_type, "Cache-Control": "public, max-age=31536000, immutable" },
  });
}
