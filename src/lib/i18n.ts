import { register, init, addMessages } from 'svelte-i18n';
import * as advertise from './translations/advertise';
import * as components from './translations/components';

register('he', () => Promise.resolve({
    site_title: "הגמח הארצי",
    site_subtitle: "כל הגמחים תחת קורת גג אחת",
    contact_us: "צור קשר",
    all_rights_reserved: "כל הזכויות שמורות",
    search_placeholder: "חפש לפי שם, עניין או עיר...",
    search_button: "חפש",
    search_results: "תוצאות חיפוש",
    no_results: "לא נמצאו תוצאות",
    all_categories: "כל הקטגוריות",
    filter_by_city: "סנן לפי עיר",
    all_cities: "כל הערים",
    gemach_name: "שם הגמח",
    gemach_city: "עיר",
    gemach_category: "קטגוריה",
    gemach_phone: "טלפון",
    gemach_description: "תיאור",
    add_gemach: "הוסף גמח",
    about: "אודות",
    back_home: "חזרה לדף הבית",
    login_register: "התחבר / הרשם",
    connected: "מחוברים",
    categories: {
        clothing: "ביגוד",
        baby: "תינוקות",
        books: "ספרים",
        furniture: "ריהוט",
        medical: "ציוד רפואי ותרופות",
        food: "מזון",
        tools: "כלים",
        wedding: "חתונה",
        judaism: "יהדות",
        initiatives: "מיזמים חשובים לציבור",
        other: "אחר"
    }
}));

register('en', () => Promise.resolve({
    site_title: "National Gemach",
    site_subtitle: "All Gemachs Under One Roof",
    contact_us: "Contact Us",
    all_rights_reserved: "All Rights Reserved",
    search_placeholder: "Search by name, topic or city...",
    search_button: "Search",
    search_results: "Search Results",
    no_results: "No results found",
    all_categories: "All Categories",
    filter_by_city: "Filter by City",
    all_cities: "All Cities",
    gemach_name: "Gemach Name",
    gemach_city: "City",
    gemach_category: "Category",
    gemach_phone: "Phone",
    gemach_description: "Description",
    add_gemach: "Add Gemach",
    about: "About",
    back_home: "Back to Home",
    login_register: "Login / Register",
    connected: "Online",
    categories: {
        clothing: "Clothing",
        baby: "Baby",
        books: "Books",
        furniture: "Furniture",
        medical: "Medical Equipment",
        food: "Food",
        tools: "Tools",
        wedding: "Wedding",
        judaism: "Judaism",
        initiatives: "Important Public Initiatives",
        other: "Other"
    }
}));

register('ru', () => Promise.resolve({
    site_title: "Национальный Гемах",
    site_subtitle: "Все Гемахи под одной крышей",
    search_placeholder: "Поиск по названию, теме или городу...",
    search_button: "Искать",
    search_results: "Результаты поиска",
    no_results: "Результаты не найдены",
    all_categories: "Все категории",
    filter_by_city: "Фильтр по городу",
    all_cities: "Все города",
    gemach_name: "Название гемаха",
    gemach_city: "Город",
    gemach_category: "Категория",
    gemach_phone: "Телефон",
    gemach_description: "Описание",
    add_gemach: "Добавить гемах",
    contact_us: "Связаться с нами",
    about: "О нас",
    all_rights_reserved: "Все права защищены",
    back_home: "На главную",
    login_register: "Войти / Зарегистрироваться",
    connected: "Онлайн",
    categories: {
        clothing: "Одежда",
        baby: "Для малышей",
        books: "Книги",
        furniture: "Мебель",
        medical: "Медоборудование",
        food: "Еда",
        tools: "Инструменты",
        wedding: "Свадьба",
        judaism: "Иудаизм",
        initiatives: "Важные общественные инициативы",
        other: "Другое"
    }
}));

// מילונים מודולריים (כמו ב"קהילה בשכונה") - בונה הפרסומות והטור הימני.
// addMessages סינכרוני, ולכן המחרוזות זמינות כבר ברינדור השרת.
for (const mod of [advertise, components]) {
    addMessages('he', mod.he);
    addMessages('en', mod.en);
    addMessages('ru', mod.ru);
}

init({
    fallbackLocale: 'he',
    // תמיד עברית כברירת מחדל — שפת המכשיר לא קובעת; רק בחירה ידנית שנשמרה
    initialLocale: (typeof window !== 'undefined' && localStorage.getItem('lang')) || 'he',
});
