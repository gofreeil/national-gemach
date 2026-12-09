<script lang="ts">
    import { enhance } from '$app/forms';
    import GemachFormFields from '$lib/components/admin/GemachFormFields.svelte';
    import DraftRestoredNotice from '$lib/components/DraftRestoredNotice.svelte';
    import { formDraft } from '$lib/formDraft';
    import { createGemachDraft } from '$lib/gemachDraft.svelte';
    import { createForgivingForm } from '$lib/forgivingForm.svelte';
    import FormFeedback from '$lib/components/FormFeedback.svelte';

    let { data, form } = $props();

    // גם בפאנל: יציאה מהדף באמצע מילוי לא מוחקת את מה שהוקלד
    const draft = createGemachDraft('admin-gemach-new', { skip: () => !!form?.values });

    const initial = $derived(form?.values ?? draft.restored ?? null);

    // טופס סלחני: בדיקת חובה משלנו + משוב ליד הכפתור + כפתור שלא נתקע (ראו $lib/forgivingForm.svelte)
    const ff = createForgivingForm({ onSaved: () => draft.saved() });
</script>

<svelte:head><title>הוספת גמ"ח – פאנל ניהול</title></svelte:head>

<div class="max-w-3xl">
    <div class="flex items-center justify-between mb-4">
        <h2 class="text-xl font-black text-white">➕ הוספת גמ"ח חדש</h2>
        <a href="/admin/gemachim" class="text-sm text-gray-400 hover:text-white">→ לרשימה</a>
    </div>

    {#if draft.restored}
        <DraftRestoredNotice onDiscard={() => draft.discard()} label='טופס הגמ"ח' />
    {/if}

    <form method="POST" novalidate
        use:formDraft={draft.options}
        use:enhance={ff.enhance}
        class="card p-5 md:p-6">
        {#key initial}
            <GemachFormFields gemach={initial} categories={data.categories} cities={data.cities} />
        {/key}

        <!-- המשוב ליד הכפתור ובטווח הראייה — לא בראש הדף, שם הוא נגלל מחוץ למסך -->
        <FormFeedback {ff} error={form?.error} />

        <div class="flex items-center gap-3 mt-6 pt-5 border-t border-[#3b5794]">
            <button type="submit" disabled={ff.busy}
                class="rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 px-6 py-3 font-bold text-white transition hover:opacity-90 disabled:opacity-60">
                {ff.busy ? 'שומר...' : 'שמור גמ"ח'}
            </button>
            <a href="/admin/gemachim" class="rounded-xl bg-[#1c2f5a] hover:bg-[#2a4379] px-6 py-3 font-bold text-white transition-colors">ביטול</a>
        </div>
    </form>
</div>
