<script lang="ts">
    // "כניסה כמשתמש רגיל" למנהלים (כמו באתר יוצאים לחירות): המתג קובע עוגייה
    // view_as_user=1, והשרת (lib/server/viewAs) מתייחס למנהל/ת כמשתמש רגיל עד שתכובה.
    // העוגייה רק מורידה הרשאות, ולכן נקבעת כאן בדפדפן בלי קריאה לשרת.
    //
    // admin ידוע מראש (true/false) — משתמשים בו. אחרת, למשתמש מחובר (uid),
    // שואלים את /api/view-as פעם אחת ללשונית.
    let { admin = undefined, uid = '' }: { admin?: boolean; uid?: string | number | null } = $props();

    let viewing = $state(false);
    let asked = $state(false);
    const canSwitch = $derived(admin ?? asked);

    $effect(() => {
        const id = uid ? String(uid) : '';
        viewing = /(?:^|;\s*)view_as_user=1(?:;|$)/.test(document.cookie);
        if (viewing || admin !== undefined || !id) return;
        const key = `vau:${id}`;
        (async () => {
            try {
                const hit = sessionStorage.getItem(key);
                if (hit !== null) {
                    asked = hit === '1';
                    return;
                }
                const res = await fetch('/api/view-as');
                asked = res.ok && !!(await res.json()).admin;
                sessionStorage.setItem(key, asked ? '1' : '0');
            } catch {
                /* בלי רשת — בלי מתג */
            }
        })();
    });

    function set(on: boolean) {
        document.cookie = on
            ? 'view_as_user=1; path=/; max-age=86400; SameSite=Lax'
            : 'view_as_user=; path=/; max-age=0; SameSite=Lax';
        // מסכי ניהול חסומים למשתמש רגיל — חוזרים לדף הבית
        if (on && /^\/(admin|dashboard)(\/|$)/.test(location.pathname)) location.href = '/';
        else location.reload();
    }
</script>

{#if viewing}
    <button type="button" class="vau on" onclick={() => set(false)} title="חזרה לתצוגת מנהל/ת">
        👤 תצוגת משתמש רגיל · <u>חזרה לניהול</u>
    </button>
{:else if canSwitch}
    <button type="button" class="vau" onclick={() => set(true)} title="לראות את האתר כמו משתמש רגיל, בלי הרשאות ניהול">
        👤 כניסה כמשתמש רגיל
    </button>
{/if}

<style>
    .vau {
        position: fixed;
        bottom: 10px;
        left: 10px;
        z-index: 90;
        padding: 5px 11px;
        border-radius: 999px;
        border: 1px solid rgba(148, 163, 184, 0.45);
        background: rgba(15, 23, 42, 0.82);
        color: #e2e8f0;
        font-size: 12px;
        font-weight: 700;
        line-height: 1.3;
        font-family: inherit;
        cursor: pointer;
        opacity: 0.6;
        transition: opacity 0.15s;
        direction: rtl;
    }
    .vau:hover,
    .vau:focus-visible {
        opacity: 1;
    }
    .vau.on {
        opacity: 1;
        border-color: rgba(251, 191, 36, 0.7);
        background: rgba(69, 46, 3, 0.92);
        color: #fde68a;
    }
    @media print {
        .vau {
            display: none;
        }
    }
</style>
