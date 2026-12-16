#!/bin/bash

if [ ! $1 ] 
then
    echo "Usage: $0 <raw_marc_file>"
    exit
fi

node --max-old-space-size=5096 marc2inst-nls conf/nls-dev.json $1