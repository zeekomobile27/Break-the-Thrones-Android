import struct,sys,zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
 libraries=[n for n in z.namelist() if n.startswith('lib/') and n.endswith('.so')]
 if not libraries or not any(n.startswith('lib/arm64-v8a/') for n in libraries):raise SystemExit('No ARM64 libraries')
 for n in libraries:
  b=z.read(n)
  if b[:4]!=b'\x7fELF' or b[4]!=2 or b[5]!=1:raise SystemExit('Unexpected native ELF format: '+n)
  phoff=struct.unpack_from('<Q',b,32)[0];entsize,count=struct.unpack_from('<HH',b,54)
  for i in range(count):
   pt,_,offset,vaddr,_,_,_,align=struct.unpack_from('<IIQQQQQQ',b,phoff+i*entsize)
   if pt==1 and (align<16384 or (offset-vaddr)%16384):raise SystemExit('16 KB ELF alignment failure: '+n)
  print('16 KB load alignment:',n)
