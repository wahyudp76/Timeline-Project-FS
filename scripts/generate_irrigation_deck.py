from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE, MSO_CONNECTOR
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.dml import MSO_THEME_COLOR

OUT = 'deliverables/Progres_Irigasi_PG2_2_Slide.pptx'
prs = Presentation()
prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)
blank = prs.slide_layouts[6]

# Dashboard palette: deep green, paper, teal, lime, with workshop colors from the repo.
C = {
    'deep': '0E3032', 'deep2': '163D3E', 'ink': '152D30', 'muted': '728282',
    'paper': 'F5F7F5', 'white': 'FFFFFF', 'line': 'E1E9E4', 'teal': '087B72',
    'tealsoft': 'E6F4EF', 'lime': 'D8EE9C', 'blue': '6587BB', 'mint': '49BCA8',
    'violet': 'A49CDB', 'amber': 'D79A66', 'red': 'D17E78', 'warm': 'FFF8ED',
    'gray': 'A9B7B0', 'soft': 'EEF3EF', 'deepmuted': 'B6CDC4', 'cream': 'F9FBF8'
}
SHOPS = [('Central PG2', C['blue'], 'C'), ('FM4', C['mint'], 'F'), ('OP2', C['violet'], 'O')]


def rgb(hexstr):
    return RGBColor.from_string(hexstr)


def rect(slide, x, y, w, h, fill, radius=True, line=None, transparency=0):
    shape = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE if radius else MSO_SHAPE.RECTANGLE,
                                   Inches(x), Inches(y), Inches(w), Inches(h))
    shape.fill.solid(); shape.fill.fore_color.rgb = rgb(fill); shape.fill.transparency = transparency
    shape.line.fill.background() if not line else None
    if line:
        shape.line.color.rgb = rgb(line); shape.line.width = Pt(0.8)
    if radius:
        try: shape.adjustments[0] = 0.12
        except Exception: pass
    return shape


def line(slide, x1, y1, x2, y2, color, width=1, dash=None):
    s = slide.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(x1), Inches(y1), Inches(x2), Inches(y2))
    s.line.color.rgb = rgb(color); s.line.width = Pt(width)
    if dash: s.line.dash_style = dash
    return s


def text(slide, value, x, y, w, h, size=12, color=None, bold=False,
         font='Aptos', align=PP_ALIGN.LEFT, valign=MSO_ANCHOR.MIDDLE,
         margin=0, italic=False, char_spacing=None):
    box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = box.text_frame; tf.clear(); tf.word_wrap = True
    tf.margin_left = tf.margin_right = Inches(margin)
    tf.margin_top = tf.margin_bottom = Inches(margin)
    tf.vertical_anchor = valign
    p = tf.paragraphs[0]; p.alignment = align
    p.space_before = Pt(0); p.space_after = Pt(0)
    r = p.add_run(); r.text = value
    r.font.name = font; r.font.size = Pt(size); r.font.bold = bold; r.font.italic = italic
    r.font.color.rgb = rgb(color or C['ink'])
    if char_spacing is not None:
        r._r.get_or_add_rPr().set('spc', str(int(char_spacing * 100)))
    return box


def pill(slide, label, x, y, w, color, bg, size=9):
    rect(slide, x, y, w, .28, bg, radius=True)
    text(slide, label, x+.07, y+.01, w-.14, .25, size=size, color=color, bold=True, align=PP_ALIGN.CENTER)


def footer(slide, num, dark=False):
    color = 'A9C2B7' if dark else '81918A'
    line(slide, .64, 7.08, 12.69, 7.08, '315554' if dark else C['line'], .8)
    text(slide, 'FIELD SUPPORT PG2  /  IRIGASI 2027', .67, 7.13, 4.0, .2, 8, color, True, char_spacing=1.0)
    text(slide, f'{num}  /  02', 11.7, 7.13, .95, .2, 8, color, True, align=PP_ALIGN.RIGHT, char_spacing=1.0)


def circle(slide, x, y, d, fill):
    s = slide.shapes.add_shape(MSO_SHAPE.OVAL, Inches(x), Inches(y), Inches(d), Inches(d))
    s.fill.solid(); s.fill.fore_color.rgb = rgb(fill); s.line.fill.background()
    return s

# Slide 1 — actual timeline layout, without fabricating dates or activity rows.
s = prs.slides.add_slide(blank)
s.background.fill.solid(); s.background.fill.fore_color.rgb = rgb(C['deep'])
# Subtle topographic rings echo the dashboard hero visual.
for i, size in enumerate([2.0, 3.0, 4.05]):
    sh = s.shapes.add_shape(MSO_SHAPE.OVAL, Inches(10.25-i*.28), Inches(-1.6-i*.35), Inches(size), Inches(size))
    sh.fill.background(); sh.line.color.rgb = rgb('274E4C'); sh.line.transparency = 68; sh.line.width = Pt(1)
text(s, 'JADWAL & MILESTONE     /     01', .72, .44, 5.0, .25, 9, C['lime'], True, char_spacing=1.55)
text(s, 'Timeline aktivitas irigasi', .72, .84, 9.8, .52, 28, C['white'], True)
text(s, 'Rencana kerja per bengkel  ·  Periode proyek 2027', .74, 1.40, 8.5, .28, 12, 'B6CDC4')
pill(s, 'DASHBOARD PG2', 10.75, .48, 1.85, C['lime'], '1D4543', 8)

# Main chart frame and axis.
rect(s, .68, 1.95, 11.98, 4.37, 'F8FBF8', radius=True)
text(s, 'PETA RENCANA TAHUNAN', .98, 2.18, 4.0, .22, 9, '5E7A6E', True, char_spacing=1.25)
text(s, 'Aktivitas mengikuti rentang rencana mulai–selesai pada dashboard.', .98, 2.48, 7.7, .25, 11, '61786F')
# timeline legend
rect(s, 9.62, 2.23, .22, .10, 'B9D0C5', radius=True)
text(s, 'rentang rencana', 9.92, 2.16, 1.18, .24, 8, '6A8176')
rect(s, 11.13, 2.23, .22, .10, C['teal'], radius=True)
text(s, 'progres aktual', 11.43, 2.16, 1.0, .24, 8, '6A8176')
# Chart area: 12 month columns; no bars since the repo does not contain live rows.
left, right = 3.55, 12.25
month_w = (right-left)/12
for m in range(12):
    x = left + m*month_w
    text(s, ['JAN','FEB','MAR','APR','MEI','JUN','JUL','AGU','SEP','OKT','NOV','DES'][m], x, 3.02, month_w, .25, 8, '6A8176', True, align=PP_ALIGN.CENTER)
    line(s, x, 3.34, x, 5.77, 'E1EAE4', .65)
line(s, right, 3.34, right, 5.77, 'E1EAE4', .65)
for i, (shop, color, initial) in enumerate(SHOPS):
    y = 3.55 + i*.72
    # Label and workshop identity
    circle(s, .99, y+.07, .34, color)
    text(s, initial, 1.0, y+.075, .32, .32, 9, C['white'], True, align=PP_ALIGN.CENTER)
    text(s, shop, 1.47, y, 1.86, .24, 10, C['ink'], True)
    text(s, 'Jadwal & progres', 1.47, y+.25, 1.82, .20, 8, '7F9188')
    # Neutral empty plan lane, intentionally not rendered as activity progress.
    rect(s, left+.04, y+.08, right-left-.08, .18, 'EEF3EF', radius=True)
    text(s, 'bar rencana belum tersedia', left+.06, y+.035, right-left-.12, .24, 8, '9AA9A1', align=PP_ALIGN.CENTER)
    if i < 2: line(s, .98, y+.60, 12.35, y+.60, 'EBF0EC', .6)
# Honest context banner.
rect(s, .98, 5.87, 11.38, .30, 'FFF5E8', radius=True)
circle(s, 1.10, 5.965, .10, C['amber'])
text(s, 'Snapshot aktivitas tidak tersimpan di repo: nama aktivitas, tanggal rencana, status, dan progres aktual perlu ditarik dari spreadsheet.',
     1.30, 5.90, 10.75, .23, 9, '7C654D')
footer(s, '01', dark=True)

# Slide 2 — progress status interpretation and decision cues, with no invented counts.
s = prs.slides.add_slide(blank)
s.background.fill.solid(); s.background.fill.fore_color.rgb = rgb(C['paper'])
# dark masthead
rect(s, 0, 0, 13.333, 1.62, C['deep'], radius=False)
text(s, 'PROGRES LAPANGAN     /     02', .72, .38, 5.2, .22, 9, C['lime'], True, char_spacing=1.5)
text(s, 'Posisi progres & titik perhatian', .72, .73, 9.7, .50, 26, C['white'], True)
text(s, 'Apa yang sudah berjalan, tertunda, atau perlu dipantau dekat target.', .74, 1.25, 9.0, .22, 11, 'B6CDC4')
pill(s, 'BACAAN REPO', 10.88, .52, 1.72, 'D8EE9C', '1D4543', 8)

# Top insight strip: the readout can only be finalized when spreadsheet rows are supplied.
rect(s, .68, 1.90, 11.98, .72, C['white'], radius=True, line='E3EAE5')
rect(s, .68, 1.90, .08, .72, C['amber'], radius=False)
text(s, 'STATUS SAAT INI', .94, 2.06, 1.42, .18, 8, '7E8E85', True, char_spacing=1.05)
text(s, 'Belum terverifikasi dari repo', 2.45, 2.01, 3.9, .28, 15, C['ink'], True)
text(s, 'Repo menyimpan dashboard dan skema data; baris aktivitas hidup berada di spreadsheet yang tidak ikut ter-clone.',
     6.56, 2.02, 5.65, .42, 10, '657970')

# Four status cards: status labels are factual; counts are deliberately omitted.
cards = [
    ('01', 'BERJALAN', 'Pekerjaan yang statusnya dilaporkan sedang berjalan.', C['teal'], C['tealsoft'], 'Butuh: progres aktual / realisasi'),
    ('02', 'TERTUNDA', 'Perlu dibaca dari status lapangan dan catatan kendala.', C['amber'], 'FFF5E8', 'Tinjau kendala & tindak lanjut'),
    ('03', 'MENDEKATI TARGET', 'Pantau target rencana dalam 7 hari ke depan, termasuk hari ini.', C['blue'], 'EEF3F9', 'Indikasi follow-up, bukan keterlambatan'),
    ('04', 'SELESAI', 'Ditampilkan hanya jika status aktivitas dilaporkan Selesai.', '568B67', 'EFF6EF', 'Verifikasi laporan / realisasi'),
]
positions = [(.68, 2.88), (6.77, 2.88), (.68, 4.12), (6.77, 4.12)]
for (num, label, desc, accent, bg, action), (x, y) in zip(cards, positions):
    rect(s, x, y, 5.89, 1.06, C['white'], radius=True, line='E2E9E4')
    rect(s, x, y, .07, 1.06, accent, radius=False)
    pill(s, num, x+.23, y+.18, .47, accent, bg, 8)
    text(s, label, x+.82, y+.15, 3.45, .25, 11, C['ink'], True, char_spacing=.55)
    text(s, desc, x+.82, y+.43, 4.72, .25, 9, '687B71')
    text(s, action, x+.82, y+.76, 4.65, .18, 8, accent, True)
    text(s, '—', x+5.13, y+.21, .46, .35, 20, accent, True, align=PP_ALIGN.CENTER)
    text(s, 'angka', x+5.08, y+.56, .55, .16, 7, '8A9991', align=PP_ALIGN.CENTER)

# Reading rules/action band.
rect(s, .68, 5.46, 11.98, 1.18, C['deep'], radius=True)
text(s, 'CARA BACA & LANGKAH BERIKUTNYA', .97, 5.67, 3.2, .18, 8, C['lime'], True, char_spacing=1.15)
# three short rules aligned across the band
rule_x = [1.0, 4.95, 8.94]
rules = [
    ('A', 'Target lewat ≠ pasti terlambat', 'Konfirmasi ke bengkel sebelum eskalasi.'),
    ('B', 'Progres kosong ≠ 0%', 'Jangan isi angka tanpa laporan aktual.'),
    ('C', 'Sinkron 3 bengkel', 'Ambil hitungan & PIC sebelum dibagikan.'),
]
for idx, ((tag, head, sub), x) in enumerate(zip(rules, rule_x)):
    circle(s, x, 5.99, .26, '315954')
    text(s, tag, x, 6.00, .26, .23, 8, C['lime'], True, align=PP_ALIGN.CENTER)
    text(s, head, x+.39, 5.95, 3.3, .20, 9, C['white'], True)
    text(s, sub, x+.39, 6.20, 3.35, .19, 8, 'B6CDC4')
footer(s, '02', dark=False)

# Presentation metadata and exact count guard.
prs.core_properties.title = 'Progres Irigasi PG2 — 2 slide'
prs.core_properties.subject = 'Timeline dan status progres berdasarkan struktur repo Field Support PG2'
prs.core_properties.author = 'Field Support PG2'
assert len(prs.slides) == 2
import os
os.makedirs(os.path.dirname(OUT), exist_ok=True)
prs.save(OUT)
print(OUT)
