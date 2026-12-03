import test from 'node:test';
import assert from 'node:assert/strict';
import {addressParts} from '../src/lib/admin/address-autocomplete.ts';
import {cityTravelFee,bookingTravel} from '../src/lib/admin/model.ts';
test('Google New address components fill city, postal code and country',()=>{
 assert.deepEqual(addressParts({formattedAddress:'123 Main St, Vancouver, BC V5K 1A1, Canada',addressComponents:[{longText:'Vancouver',types:['locality']},{longText:'V5K 1A1',types:['postal_code']},{longText:'Canada',shortText:'CA',types:['country']}]}),{address:'123 Main St, Vancouver, BC V5K 1A1, Canada',city:'Vancouver',postal_code:'V5K 1A1',country:'CA'});
 assert.equal(addressParts({addressComponents:[{longText:'Langley',types:['administrative_area_level_3']}]}).city,'Langley');
 assert.equal(addressParts({}).postal_code,'');
});
test('saved city determines travel, including cities the legacy parser does not recognize',()=>{
 assert.equal(cityTravelFee(' burnaby '),0);assert.equal(cityTravelFee('Victoria'),35);assert.equal(cityTravelFee(''),null);
 assert.equal(bookingTravel({city:'Victoria',address:'123 Street, Burnaby'} as any),35);
 assert.equal(bookingTravel({city:'Burnaby',address:'123 Street, Vancouver'} as any),0);
 assert.equal(bookingTravel({address:'123 Street, Vancouver'} as any),35);
});
