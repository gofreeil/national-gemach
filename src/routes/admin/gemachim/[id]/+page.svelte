<script lang="ts">
    import { enhance } from '$app/forms';
    import GemachFormFields from '$lib/components/admin/GemachFormFields.svelte';
    import DraftRestoredNotice from '$lib/components/DraftRestoredNotice.svelte';
    import { formDraft } from '$lib/formDraft';
    import { createGemachDraft } from '$lib/gemachDraft.svelte';
    import { createForgivingForm } from '$lib/forgivingForm.svelte';
    import FormFeedback from '$lib/components/FormFeedback.svelte';

    let { data, form } = $props();
    let confirmDelete = $state(false);

    const draft = createGemachDraft(`admin-gemach-edit:${data.gemach.id}`, { skip: () => !!form?.values });

    // בעריכה: אם הייתה שגיאה נשתמש בערכים שהוזנו, אחרת בשינויים שלא נשמרו,
    // ואחרת בגמ"ח מה-DB
    const initial = $derived(form?.values ?? draft.restored ?? data.gemach);

    // טופס סלחני: בדיקת חובה משלנו + משוב ליד הכפתור + כפתור שלא נתקע (ראו $lib/forgivingForm.svelte)
    const ff = createForgivingForm({ onSaved: () => draft.saved() });
    // מחיקה: אותו דפוס — כפתור שלא נתקע, וכשל מוצג ליד הכפתור
    const ffDelete = createForgivingForm({ id: 'delete-feedback' });
</script>

<svelte:head><title>עריכת {data.gemach.name} – פאנל ניהול</title></svelte:head>

<div class="max-w-3xl">
    <div class="flex items-center justify-between mb-4">
        <h2 class="text-xl font-black text-white">✏️ עריכת גמ"ח</h2>
        <a href="/admin/gemachim" class="text-sm text-gray-400 hover:text-white">→ לרשימה</a>
    </div>

    {#if draft.restored}
        <DraftRestoredNotice onDiscard={() => draft.discard()} label="העריכה" />
    {/if}

    <form method="POST" action="?/update" novalidate
        use:formDraft={draft.options}
        use:enhance={ff.enhance}
        class="card p-5 md:p-6">
        {#key initial}
            <GemachFormFields gemach={initial} categories={data.categories} cities={data.cities} />
        {/key}

        <!-- המשוב ליד הכפתור ובטווח הראייה — לא בראש הדף, שם הוא נגלל מחוץ למסך -->
        <FormFeedback {ff} error={form?.deleteFailed ? '' : form?.error} />

        <div class="flex flex-wrap items-center gap-3 mt-6 pt-5 border-t border-[#3b5794]">
            <button type="submit" disabled={ff.busy}
                class="rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 px-6 py-3 font-bold text-white transition hover:opacity-90 disabled:opacity-60">
                {ff.busy ? 'שומר...' : 'שמור שינויים'}
            </button>
            <a href="/admin/gemachim" class="rounded-xl bg-[#1c2f5a] hover:bg-[#2a4379] px-6 py-3 font-bold text-white transition-colors">ביטול</a>
            <span class="flex-1"></span>
            {#if !confirmDelete}
                <button type="button" onclick={() => confirmDelete = true}
                    class="rounded-xl bg-red-900/40 border border-red-500/30 text-red-300 px-5 py-3 font-bold hover:bg-red-900/60 transition-colors">
                    🗑️ מחיקה
                </button>
            {/if}
        </div>
    </form>

    {#if confirmDelete}
        <div class="mt-4 card p-5 border-red-500/30 bg-red-500/5">
            <p class="text-red-200 font-bold mb-1">למחוק את "{data.gemach.name}"?</p>
            <p class="text-sm text-gray-400 mb-4">הגמ"ח יימחק לצמיתות מהמאגר — כולל מאתר "קהילה בשכונה". לא ניתן לשחזר.</p>
            <div class="flex items-center gap-3">
                <form method="POST" action="?/delete" use:enhance={ffDelete.enhance}>
                    <button type="submit" disabled={ffDelete.busy}
                        class="rounded-xl bg-red-600 hover:bg-red-500 px-6 py-3 font-bold text-white transition-colors disabled:opacity-60">
                        {ffDelete.busy ? 'מוחק...' : 'כן, מחק לצמיתות'}
                    </button>
                </form>
                <button type="button" onclick={() => confirmDelete = false}
                    class="rounded-xl bg-[#1c2f5a] hover:bg-[#2a4379] px-6 py-3 font-bold text-white transition-colors">ביטול</button>
            </div>
            <FormFeedback ff={ffDelete} error={form?.deleteFailed ? form.error : ''} />
        </div>
    {/if}
</div>
