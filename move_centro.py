import re
p='src/App.jsx'
s=open(p,encoding='utf-8').read()

start_marker="                   <button\n                     onClick={() => {\n                       if (logAction('CENTRO DERECHA'))"
end_marker="                   <button\n                     onClick={() => {\n                       if (logAction('CORNER IZQUIERDA'))"

i=s.index(start_marker)
j=s.index(end_marker)
block=s[i:j]  # includes both centro buttons plus trailing newline
# remove block
s2=s[:i]+s[j:]
# insertion point: before FALTA DERECHA button
ins_marker="                   <button\n                     onClick={() => {\n                       if (logAction('FALTA DERECHA'))"
k=s2.index(ins_marker)
# insert block before ins_marker
s3=s2[:k]+block+s2[k:]
open(p,'w',encoding='utf-8').write(s3)
print("done")
PY