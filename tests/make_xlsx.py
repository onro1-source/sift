import sys,datetime as D,random,openpyxl
o=sys.argv[1];random.seed(3)
w=openpyxl.Workbook();s=w.active;s.title='Orders';s['B2']='Order report'
for c,h in zip('BCDEFG',['When','Team','Amount','Margin','Started','Paid']): s[c+'4']=h
T=0
for i in range(300):
    r=5+i;a=round(random.uniform(-20,900),2);T+=a
    s[f'B{r}']=D.datetime(2026,1,1)+D.timedelta(days=i);s[f'B{r}'].number_format='d-mmm-yy'
    s[f'C{r}']=['Red & co','Blue <b>','Grün'][i%3];s[f'D{r}']=a;s[f'D{r}'].number_format='[$€-407] #,##0.00;[Red]-[$€-407] #,##0.00'
    s[f'E{r}']=.1+i/1000;s[f'E{r}'].number_format='0.0%';s[f'F{r}']=D.time(9,30);s[f'G{r}']=i%2==0
t=w.create_sheet('Small');[t.append(x) for x in [['k','v'],['a',0.1+0.2],['b','=1/0'],['c',3]]]
h=w.create_sheet('Secret');h.append(['x','y']);h.append([1,2]);h.sheet_state='hidden';w.create_sheet('Empty')
w.save(o+'/t.xlsx')
w=openpyxl.Workbook(write_only=True);s=w.create_sheet('Big');s.append(['id','City','Value'])
for i in range(50000): s.append([i+1,f'City {i%40}',i*1.5])
w.save(o+'/big.xlsx');open(o+'/bad.xlsx','wb').write(open(o+'/t.xlsx','rb').read()[:3000]);open(o+'/old.xls','wb').write(b'\xd0\xcf\x11\xe0'+b'\0'*600)
print(round(T,2))
