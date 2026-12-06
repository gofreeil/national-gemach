import { json } from '@sveltejs/kit';
import type { RequestHandler } from '@sveltejs/kit';
import { resolveRole } from '$lib/server/admin';

/**
 * GET /api/view-as — האם למשתמש המחובר יש הרשאת ניהול באתר. לפי זה ההדר מציע
 * למנהלים "כניסה כמשתמש רגיל" (ViewAsUser.svelte). נשאל פעם אחת ללשונית, no-store.
 */
export const GET: RequestHandler = async (event) => {
    event.setHeaders({ 'cache-control': 'private, no-store' });
    const { locals } = event;
    let admin = false;
    try {
        admin = (await resolveRole((await locals.auth())?.user)) !== null;
    } catch {
        /* אורח / שרת המשתמשים לא זמין — בלי מתג */
    }
    return json({ admin });
};
