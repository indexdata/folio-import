lib=morgan
user=charles
home=/home/$(user)
wd=$(home)/folio-import
etc=$(wd)/etc/$(lib)
inv2=$(wd)/inventory2
acq=$(wd)/acquisitions
pat=$(wd)/patrons
util=$(wd)/util
conf=$(inv2)/conf/$(lib).json
login=$(wd)/configs/json/$(lib)-test.json
data=$(home)/$(lib)
ref=$(data)/ref
iref=$(ref)/inv
uref=$(ref)/usr
aref=$(ref)/acq
idir=$(data)/inv
udir=$(data)/usr
adir=$(data)/auth
cdir=$(data)/circ
vdir=$(data)/org
in=$(data)/incoming
raw=$(in)/Bib*mrc
mfhds=$(in)/Holdings*mrc
mfile=$(idir)/bibs.mrc
supp=$(in)/BibSup*xlsx
hsup=$(in)/HoldingsSup*xlsx
xlsx=$(in)/Items*xlsx
csv=$(in)/*Items.csv
usersx=$(in)/Users*xlsx
ucsv=$(udir)/users.csv
araw=$(in)/Author*mrc
log=$(data)/log

instances: $(izip)
	rm -f $(mfile)
	cp $(raw) $(mfile)
	cat $(mfhds) >> $(mfile)
	cd $(util); node xlsx2csv $(supp)
	cd $(idir); rm -f sup.csv; ln -s $(in)/BibSup*csv sup.csv
	cd $(inv2); node marc2inst-morgan $(conf) $(mfile) > $(log)/makeInst.log &
	tail -f $(log)/makeInst.log

items: $(xlsx)
	cd $(util); node xlsx2csv $(hsup)
	cd $(idir); rm -f hsup.csv; ln -s $(in)/HoldingsSup*csv hsup.csv
	cd $(util); node xlsx2csv $(xlsx)
	wc -l $(csv)
	mv $(csv) $(idir)/items.csv
	cd $(inv2); node holdingsItems-morgan $(conf) $(idir)/bibs-mfhds.jsonl > $(log)/makeHoldingsItems.log &
	tail -f $(log)/makeHoldingsItems.log


split-inventory:
	cd $(idir); split -l 80000 bibs-instances.jsonl in-
	cd $(idir); split -l 80000 bibs-srs.jsonl sr-
	cd $(idir); split -l 80000 bibs-mfhds-holdings.jsonl ho-
	cd $(idir); split -l 90000 bibs-mfhds-items.jsonl it-
	cd $(idir); split -l 5000 bibs-mfhds-bwp.jsonl bw-

authorities: $(araw)
	cd $(adir); rm -f auth.mrc; ln -s $(araw) auth.mrc
	cd $(inv2); node marc2auth $(conf) $(adir)/auth.mrc > $(log)/makeAuth.log &
	tail -f $(log)/makeAuth.log

split-authorities: $(adir)/auth-authorities.jsonl
	cd $(adir); split -l 60000 auth-authorities.jsonl aut-
	cd $(adir); split -l 60000 auth-srs.jsonl asr-

users: $(usersx)
	cd $(wd)/util; node xlsx2csv $(usersx)
	rm -f $(ucsv)
	ln -s $(in)/Users*csv $(ucsv)
	wc $(ucsv)
	cd $(wd)/patrons; node morganUsers $(ref)/usr $(ucsv) > $(log)/makeUsers.log
	cat $(log)/makeUsers.log

split-users: $(udir)/users-users.jsonl
	cd $(udir); split -l 3000 users-users.jsonl uu-
	cd $(udir); split -l 3000 users-perms.jsonl up-
	cd $(udir); split -l 3000 users-request-prefs.jsonl ur-
	cd $(udir); split -l 8000 users-notes.jsonl un-
	wc -l $(udir)/u?-a?

organizations: $(vzip)
	cd $(vdir); rm -f vendors.sh; ln -s $(etc)/bin/vendors.sh .
	cp $(vzip) $(vdir)
	cd $(vdir); unzip *.zip
	cd $(acq); node aasOrgs $(aref) $(vdir) > $(log)/makeOrgs.log
	cat $(log)/makeOrgs.log

setup:
	cp $(login) $(wd)/config.json
	jq '. | .logpath="$(log)"' $(wd)/config.json > tmp
	mv tmp $(wd)/config.json
	mkdir -p $(ref)
	mkdir -p $(log)
	mkdir -p $(idir)
	mkdir -p $(adir)
	mkdir -p $(udir)
	mkdir -p $(vdir)
	mkdir -p $(in)
	cd $(wd); node migrationRef.js $(ref)

clean:
	rm -rf $(ref)

really-clean:
	rm -rf $(ref)
	rm -rf $(log)
	rm -rf $(idir)
	rm -rf $(udir)
	rm -rf $(adir)
	rm -rf $(cdir)
	rm -rf $(in)
	rm -rf $(odir)
	rm -rf $(vdir)

