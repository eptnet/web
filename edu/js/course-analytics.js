const CourseAnalytics = {
    supabase: null,
    course: null,

    escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    },

    escapeAttr(str) {
        return this.escapeHtml(str)
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    },

    async init() {
        const SUPABASE_URL = 'https://seyknzlheaxmwztkfxmk.supabase.co';
        const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNleWtuemxoZWF4bXd6dGtmeG1rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDkyNjc5MTQsImV4cCI6MjA2NDg0MzkxNH0.waUUTIWH_p6wqlYVmh40s4ztG84KBPM_Ut4OFF6WC4E';
        this.supabase = window.supabaseClient || (window.supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY));

        const { data: { session } } = await this.supabase.auth.getSession();
        if (!session) { window.location.href = '/edu/'; return; }

        const urlParams = new URLSearchParams(window.location.search);
        const slug = urlParams.get('c');
        if (!slug) { window.location.href = '/edu/'; return; }

        await this.loadData(slug, session.user.id);
    },

    async loadData(slug, userId) {
        try {
            const { data: course, error } = await this.supabase
                .from('nooc_courses')
                .select(`*, nooc_modules(id, nooc_lessons(id))`)
                .eq('slug', slug)
                .maybeSingle();

            if (error || !course) throw error || new Error('Curso no encontrado');

            if (course.created_by !== userId) {
                alert('Acceso denegado: No eres el creador de este curso.');
                window.location.href = '/edu/';
                return;
            }
            this.course = course;

            document.getElementById('course-title').textContent = course.title;
            document.getElementById('btn-edit-course').onclick = () => {
                sessionStorage.setItem('activeCourse', JSON.stringify(course));
                window.location.href = `/edu/nooc-editor.html?c=${encodeURIComponent(course.slug)}`;
            };

            if (course.bsky_uri) {
                const rkey = course.bsky_uri.split('/').pop();
                document.getElementById('link-course-forum').href = `https://bsky.app/profile/cursos.epistecnologia.com/post/${rkey}`;

                this.supabase.functions.invoke('bsky-lexicon-api', {
                    body: { action: 'get_post_thread', uri: course.bsky_uri }
                }).then((res) => {
                    if (res.data && res.data.thread && res.data.thread.post) {
                        document.getElementById('stat-comments').textContent = res.data.thread.post.replyCount || 0;
                    } else {
                        document.getElementById('stat-comments').textContent = '0';
                    }
                }).catch(() => { document.getElementById('stat-comments').textContent = 'N/A'; });
            } else {
                document.getElementById('stat-comments').textContent = '0';
            }

            let totalLessons = 0;
            const lessonIds = [];
            (course.nooc_modules || []).forEach((m) => {
                totalLessons += (m.nooc_lessons || []).length;
                (m.nooc_lessons || []).forEach((l) => lessonIds.push(l.id));
            });

            const { data: enrollments } = await this.supabase
                .from('nooc_enrollments')
                .select(`created_at, user_id, profiles(display_name, username, avatar_url, orcid)`)
                .eq('course_id', course.id);

            document.getElementById('stat-students').textContent = enrollments ? enrollments.length : 0;

            let progressData = [];
            if (lessonIds.length > 0) {
                const { data } = await this.supabase
                    .from('nooc_progress')
                    .select('user_id, lesson_id')
                    .in('lesson_id', lessonIds);
                progressData = data || [];
            }

            const studentIds = enrollments ? enrollments.map((e) => e.user_id) : [];
            let bskyData = [];
            if (studentIds.length > 0) {
                const { data } = await this.supabase
                    .from('bsky_credentials')
                    .select('user_id, handle')
                    .in('user_id', studentIds);
                bskyData = data || [];
            }

            this.renderStudentTable(enrollments, progressData, bskyData, totalLessons);

            const roomName = `ept_aula_${course.slug.replace(/[^a-zA-Z0-9]/g, '_')}`;

            document.getElementById('btn-cafe-asistente').onclick = () => {
                window.open(`https://vdo.ninja/?room=${roomName}&meshcast&chat&autostart&webcam&screensharebutton&sl&l&avatar`, '_blank', 'noopener');
            };

            document.getElementById('btn-cafe-director').onclick = () => {
                window.open(`https://vdo.ninja/?director=${roomName}`, '_blank', 'noopener');
            };

        } catch (err) {
            console.error(err);
            document.getElementById('course-title').textContent = 'Error al cargar datos';
        }
    },

    renderStudentTable(enrollments, progressData, bskyData, totalLessons) {
        const tbody = document.getElementById('students-tbody');

        if (!enrollments || enrollments.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" class="table-empty-cell">Aún no hay alumnos matriculados.</td></tr>';
            return;
        }

        let totalProgressSum = 0;
        let html = '';

        enrollments.forEach((enroll) => {
            const profile = enroll.profiles;
            const bsky = bskyData?.find((b) => b.user_id === enroll.user_id);
            const handleText = bsky ? `@${bsky.handle}` : 'No vinculado';

            const userProgressCount = progressData ? progressData.filter((p) => p.user_id === enroll.user_id).length : 0;
            const progressPercent = totalLessons > 0 ? Math.round((userProgressCount / totalLessons) * 100) : 0;
            totalProgressSum += progressPercent;

            const date = new Date(enroll.created_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
            const avatarSrc = this.escapeAttr(profile?.avatar_url || `https://api.dicebear.com/9.x/shapes/svg?seed=${encodeURIComponent(enroll.user_id)}`);
            const studentName = this.escapeHtml(profile?.display_name || profile?.username || 'Estudiante');
            const orcidHtml = profile?.orcid ? `<div class="student-orcid">ORCID: ${this.escapeHtml(profile.orcid)}</div>` : '';

            html += `
                <tr class="student-row">
                    <td>
                        <div class="student-identity">
                            <img src="${avatarSrc}" alt="${this.escapeAttr(profile?.display_name || profile?.username || 'Estudiante')}" class="student-avatar">
                            <strong>${studentName}</strong>
                        </div>
                    </td>
                    <td>
                        <div class="student-handle">${this.escapeHtml(handleText)}</div>
                        ${orcidHtml}
                    </td>
                    <td>
                        <div class="progress-wrap">
                            <div class="progress-bar-bg"><div class="progress-bar-fill" style="width: ${progressPercent}%;"></div></div>
                            <span class="progress-pct">${progressPercent}%</span>
                        </div>
                    </td>
                    <td class="student-date">${this.escapeHtml(date)}</td>
                    <td>
                        ${bsky ? `<a href="https://bsky.app/profile/${encodeURIComponent(bsky.handle)}" target="_blank" rel="noopener noreferrer" class="btn-contact-student"><i class="fa-solid fa-paper-plane"></i> Contactar</a>` : '-'}
                    </td>
                </tr>
            `;
        });

        tbody.innerHTML = html;

        const avgProgress = enrollments.length > 0 ? Math.round(totalProgressSum / enrollments.length) : 0;
        document.getElementById('stat-progress').textContent = `${avgProgress}%`;
    }
};

document.addEventListener('DOMContentLoaded', () => CourseAnalytics.init());
